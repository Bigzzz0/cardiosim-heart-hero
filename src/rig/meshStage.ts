/**
 * Draws layered character art as bending triangle meshes, the way Live2D does.
 * One hidden WebGL canvas serves every character on the page; each character copies its
 * picture from it, so a page never runs into the browser's limit on WebGL contexts.
 */
export interface PartSpec {
  id: string;
  /** Rest box in the character's own art coordinates. */
  x: number; y: number; w: number; h: number;
  /** Largest mesh cell in art units. Small for faces and joints, large for stiff cloth. */
  cell: number;
  /** Draw this part only inside another one, as an iris inside the white of the eye. */
  inside?: string;
}
export type PartArt = PartSpec & { image: TexImageSource };
export type Point = [number, number];
/** Moves one rest point. For a part with `inside`, `mask` receives the matching rest point of that other part. */
export type Bend = (part: string, x: number, y: number, out: Point, mask: Point) => void;
export interface Look { bend: Bend; alpha(part: string): number; tint?(part: string): readonly [number, number, number] }
export interface View { x: number; y: number; width: number; height: number }

type Mesh = PartSpec & {
  texture: WebGLTexture; columns: number; rows: number; rest: Float32Array; data: Float32Array;
  buffer: WebGLBuffer; index: WebGLBuffer; count: number; array: WebGLVertexArrayObject;
};
const STRIDE = 6; // x, y, u, v, mask u, mask v
const WHITE = [1, 1, 1] as const;

const VERTEX = `#version 300 es
in vec2 at; in vec2 uv; in vec2 maskUv; uniform vec4 view; out vec2 vUv; out vec2 vMask;
void main() { vUv = uv; vMask = maskUv; vec2 p = (at - view.xy) / view.zw; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision mediump float; in vec2 vUv; in vec2 vMask; uniform sampler2D art; uniform sampler2D mask; uniform float masked; uniform vec4 colour; out vec4 result;
void main() {
  vec4 c = texture(art, vUv, -.6); c.rgb *= colour.rgb; c *= colour.a;
  if (masked > .5) { vec2 within = step(vec2(0.), vMask) * step(vMask, vec2(1.)); c *= texture(mask, vMask).a * within.x * within.y; }
  result = c;
}`;

class Stage {
  readonly canvas = document.createElement('canvas');
  readonly gl: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private view!: WebGLUniformLocation | null;
  private colour!: WebGLUniformLocation | null;
  private masked!: WebGLUniformLocation | null;
  generation = 0;
  lost = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.canvas = gl.canvas as HTMLCanvasElement;
    this.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.generation += 1; this.prepare(); });
    this.prepare();
  }

  private prepare() {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    ['at', 'uv', 'maskUv'].forEach((name, index) => gl.bindAttribLocation(program, index, name));
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'art'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'mask'), 1);
    this.view = gl.getUniformLocation(program, 'view');
    this.colour = gl.getUniformLocation(program, 'colour');
    this.masked = gl.getUniformLocation(program, 'masked');
    this.program = program;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  build(part: PartArt): Mesh {
    const { gl } = this;
    const { image, ...spec } = part;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const columns = Math.max(1, Math.ceil(part.w / part.cell)), rows = Math.max(1, Math.ceil(part.h / part.cell));
    const rest = new Float32Array((columns + 1) * (rows + 1) * 2);
    const data = new Float32Array((columns + 1) * (rows + 1) * STRIDE);
    const indices = new Uint16Array(columns * rows * 6);
    let at = 0, cell = 0;
    for (let row = 0; row <= rows; row += 1) for (let column = 0; column <= columns; column += 1, at += 1) {
      const u = column / columns, v = row / rows;
      rest[at * 2] = part.x + u * part.w;
      rest[at * 2 + 1] = part.y + v * part.h;
      data[at * STRIDE + 2] = u;
      data[at * STRIDE + 3] = v;
      if (row < rows && column < columns) {
        indices.set([at, at + 1, at + columns + 1, at + 1, at + columns + 2, at + columns + 1], cell);
        cell += 6;
      }
    }
    const array = gl.createVertexArray()!, buffer = gl.createBuffer()!, index = gl.createBuffer()!;
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i += 1) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, STRIDE * 4, i * 8);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { ...spec, texture, columns, rows, rest, data, buffer, index, count: indices.length, array };
  }

  release(mesh: Mesh) {
    const { gl } = this;
    gl.deleteTexture(mesh.texture);
    gl.deleteBuffer(mesh.buffer);
    gl.deleteBuffer(mesh.index);
    gl.deleteVertexArray(mesh.array);
  }

  draw(meshes: readonly Mesh[], byId: ReadonlyMap<string, Mesh>, look: Look, view: View, target: CanvasRenderingContext2D) {
    const { gl, canvas } = this;
    const { width, height } = target.canvas;
    if (canvas.width < width) canvas.width = width;
    if (canvas.height < height) canvas.height = height;
    gl.viewport(0, canvas.height - height, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform4f(this.view, view.x, view.y, view.width, view.height);
    const out: Point = [0, 0], mask: Point = [0, 0];
    for (const mesh of meshes) {
      const alpha = look.alpha(mesh.id);
      if (alpha <= .004) continue;
      const { rest, data } = mesh;
      const within = mesh.inside ? byId.get(mesh.inside) : undefined;
      for (let i = 0, count = rest.length / 2; i < count; i += 1) {
        look.bend(mesh.id, rest[i * 2], rest[i * 2 + 1], out, mask);
        data[i * STRIDE] = out[0];
        data[i * STRIDE + 1] = out[1];
        if (within) {
          data[i * STRIDE + 4] = (mask[0] - within.x) / within.w;
          data[i * STRIDE + 5] = (mask[1] - within.y) / within.h;
        }
      }
      gl.bindVertexArray(mesh.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      const tint = look.tint?.(mesh.id) ?? WHITE;
      gl.uniform4f(this.colour, tint[0], tint[1], tint[2], alpha);
      gl.uniform1f(this.masked, within ? 1 : 0);
      if (within) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, within.texture); }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, mesh.texture);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
    target.clearRect(0, 0, width, height);
    target.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
  }
}

let shared: Stage | null | undefined;

/** Undefined work on a machine that would draw this in software: the caller keeps its plain layered art. */
function stage() {
  if (shared !== undefined) return shared;
  shared = null;
  if (typeof document === 'undefined') return shared;
  try {
    let forced = false;
    try { forced = localStorage.getItem('cardiosim.mesh') === 'force'; } catch { /* Storage may be blocked. */ }
    const gl = document.createElement('canvas').getContext('webgl2', {
      alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false,
      failIfMajorPerformanceCaveat: !forced, powerPreference: 'low-power',
    });
    // Some browsers hand out a software renderer without calling it a caveat.
    const chip = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl ? String(gl.getParameter(chip ? chip.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    if (gl && (forced || !/swiftshader|llvmpipe|software|basic render/i.test(name))) shared = new Stage(gl);
  } catch { shared = null; }
  return shared;
}

export const meshSupported = () => stage() !== null;

/** One character's meshes. Survives a lost WebGL context by rebuilding from its pictures. */
export class MeshFigure {
  private meshes: Mesh[] = [];
  private byId = new Map<string, Mesh>();
  private generation = -1;

  constructor(private readonly parts: readonly PartArt[]) {}

  /** False when nothing could be drawn; the canvas then keeps its last picture. */
  draw(target: CanvasRenderingContext2D, look: Look, view: View) {
    const gpu = stage();
    if (!gpu || gpu.lost || !target.canvas.width || !target.canvas.height) return false;
    if (this.generation !== gpu.generation) {
      this.meshes = this.parts.map(part => gpu.build(part));
      this.byId = new Map(this.meshes.map(mesh => [mesh.id, mesh]));
      this.generation = gpu.generation;
    }
    gpu.draw(this.meshes, this.byId, look, view, target);
    return true;
  }

  destroy() {
    const gpu = stage();
    if (gpu && this.generation === gpu.generation) this.meshes.forEach(mesh => gpu.release(mesh));
    this.meshes = [];
    this.generation = -1;
  }
}
