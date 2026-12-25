import { warmPanels, whenIdle } from '../../late';
import { isPhone, lengthPx, uiScale } from '../screen';
import { electrodeArt, leadSocketArt, placedArtSize, placedElectrodeArt } from '../electrodeArt';
import { toolIllustrationTexture } from '../toolIllustrationTexture';
import {reducedMotion} from '../../course/preferences';
import { AmbientMotion, BedsideMotion, blinkAt, PatientReplyMotion } from '../bedsideMotion';
import { gaspPose, idleGlance, refusalPose, reliefPose } from '../patientActing';
import { MeshFigure, meshSupported } from '../../rig/meshStage';
import { paintMouthGap, PATIENT_BOUNDS, PATIENT_PARTS, PatientFigure, type PatientPose } from '../../rig/patient';
import { PatientFx } from '../patientFx';
import Phaser from 'phaser';
import { examCenterY, fitTargetsX, fitTargetsIn, liftAboveTray, stationFrame } from '../roomFraming';
import { instrumentPose, returnArc } from '../toolVisuals';
import { boardTagOffsets, createCables, createECGStation, leadDock, paintLeadGuides } from '../ecgVisuals';
import { paintDwell, paintHint } from '../hintVisuals';
import { createDaylight, createRoomMatte, groundBed, needsRoomMatte } from '../roomVisuals';
import { ASSETS } from '../../constants/assets';
import { clientToWorld, worldToClient, ROOM_UI_OCCLUDERS } from '../presentationCoordinates';
import { suppliedPatientFrame, suppliedPatientPoint } from '../suppliedPatientPresentation';
import type { AudioSystem } from '../systems/AudioSystem';
import { playCue } from '../systems/sfx';
import { fingerLift, leanFor, pullTowards, stepSpring, type Spring } from '../dragFeel';
import type { CaseEngine } from '../core/CaseEngine';
import type { InteractionEventData, PatientState, Point } from '../types';
import { ecgPreparationArt } from '../suppliedECGLayout';

export class PatientRoomScene extends Phaser.Scene {
  private patient?: Phaser.GameObjects.Image;
  private criticalPatient?: Phaser.GameObjects.Image;
  private patientRigActive = false;
  private patientChestGroup?: Phaser.GameObjects.Container;
  private patientChestBase = { x: 0, y: 0 };
  private patientHeadGroup?: Phaser.GameObjects.Container;
  private patientHeadBase = { x: 0, y: 0 };
  private patientBlanketLayer?: Phaser.GameObjects.Image;
  private patientEyeLayers: Array<{ img: Phaser.GameObjects.Image; baseScaleY: number; x: number; glance: number }> = [];
  private patientEyelashLayers: Array<{ img: Phaser.GameObjects.Image; baseScaleY: number }> = [];
  private patientBrowLayers: Array<{ img: Phaser.GameObjects.Image; baseY: number }> = [];
  private patientMouthLayer?: { img: Phaser.GameObjects.Image; baseScaleX: number; baseScaleY: number; baseY: number };
  private patientTintableParts: Phaser.GameObjects.Image[] = [];
  private motion = new BedsideMotion();
  private ambient = new AmbientMotion();
  private nextBlinkAt = 2400;
  private blinkStart = -1000;
  private motionPaused = false;
  private talkZoom = 0;
  private replyMotion = new PatientReplyMotion();
  private toolGhost?: Phaser.GameObjects.Image;
  private toolShadow?: Phaser.GameObjects.Image;
  private toolGhostLabel?: Phaser.GameObjects.Text;
  private toolDragPoint: Point | null | undefined;
  /** Set while the page itself flies the dropped tool back to the tray. */
  toolReturnsInPage = false;
  private patientBaseScale = { x: 1, y: 1 };
  private patientAnimation: PatientState['animation'] = 'dyspnea';
  private patientResponseAt = Number.NEGATIVE_INFINITY;
  private refusedAt = Number.NEGATIVE_INFINITY;
  private relievedAt = Number.NEGATIVE_INFINITY;
  private gaspAt = Number.NEGATIVE_INFINITY;
  private nextGaspAt = 5200;
  private patientFx?: PatientFx;
  private patientMeshHead?: Phaser.GameObjects.Container;
  private patientMesh?: { figure: PatientFigure; mesh: MeshFigure; image: Phaser.GameObjects.Image; density: number; drawn: string };
  private graphics?: Phaser.GameObjects.Graphics;
  private label?: Phaser.GameObjects.Text;
  private hotspotLabels = new Map<string, Phaser.GameObjects.Text>();
  private leadShadow?: Phaser.GameObjects.Ellipse;
  /** Where the lead in the hand would land. */
  private leadDrop?: Point;
  private leadCatch?: { site?: string };
  private leadSwing = 0;
  private leadMovedAt = 0;
  private leadLean: Spring = { value: 0, speed: 0 };
  private leadLift: Spring = { value: 0, speed: 0 };
  private cancelledLead?: string;
  private lastDragPoint?: Point;
  private lastDraggedTool?: string;
  private lastKind = '';
  private lastMissionId = '';
  private cameraFrameSize = '';
  private cameraWorldView = { x: 0, y: 0, width: 1000, height: 720 };
  private cameraViewport = { width: 1000, height: 720 };
  private resizeObserver?: ResizeObserver;
  private resizeFrame = 0;
  private leadTally?: Phaser.GameObjects.Text;
  private ecgBoard?: Phaser.GameObjects.Container;
  private leadLayer?: Phaser.GameObjects.Container;
  private leads = new Map<string, Phaser.GameObjects.Container>();
  private leadPorts = new Map<string, Phaser.GameObjects.Container>();
  private leadGuides?: Phaser.GameObjects.Graphics;
  private leadWires?: ReturnType<typeof createCables>;
  private heldLead?: string;
  private activeInteraction: InteractionEventData | null = null;
  private unsubscribeBus?: () => void;
  private reduceMotion = false;
  private roomMatte?: Phaser.GameObjects.Image;
  private daylight?: ReturnType<typeof createDaylight>;
  private dustMotes: Array<{ shape: Phaser.GameObjects.Arc; baseX: number; baseY: number; speed: number; phase: number }> = [];
  private deferredPhase: 'idle' | 'loading' | 'done' = 'idle';
  private ecgPhase: 'idle' | 'queued' | 'loading' | 'done' = 'idle';
  private onDeferredLoadComplete?: () => void;
  private onECGLoadComplete?: () => void;

  constructor(readonly engine: CaseEngine, readonly gameAudio: AudioSystem, readonly debug: boolean) { super('PatientRoomScene'); }

  private isMalePatient() {
    return this.engine.config.id.includes('case-02');
  }

  private queuePatientRigImages() {
    const pb = ASSETS.patientBed;
    const entries: Array<[string, string]> = [
      ['pb-neck', pb.neck],
      ['pb-topwear', pb.topwear],
      ['pb-blanket', pb.blanket],
      ['pb-handwear', pb.handwear],
      ['pb-ears', pb.ears],
      ['pb-face', pb.face],
      ['pb-eyewhite-r', pb.eyewhiteR],
      ['pb-eyewhite-l', pb.eyewhiteL],
      ['pb-irides-r', pb.iridesR],
      ['pb-irides-l', pb.iridesL],
      ['pb-eyelash-r', pb.eyelashR],
      ['pb-eyelash-l', pb.eyelashL],
      ['pb-nose', pb.nose],
      ['pb-mouth', pb.mouth],
    ];
    if (this.isMalePatient()) {
      entries.push(
        ['pb-back-hair', pb.maleBackHair],
        ['pb-eyebrow-r', pb.maleEyebrowR],
        ['pb-eyebrow-l', pb.maleEyebrowL],
        ['pb-facial', pb.maleFacial],
        ['pb-front-hair', pb.maleFrontHair],
      );
    } else {
      entries.push(
        ['pb-back-hair', pb.backHair],
        ['pb-eyebrow-r', pb.eyebrowR],
        ['pb-eyebrow-l', pb.eyebrowL],
        ['pb-front-hair', pb.frontHair],
        ['pb-headwear', pb.headwear],
      );
    }
    for (const [key, url] of entries) {
      if (!this.textures.exists(key)) this.load.image(key, url);
    }
  }

  preload() {
    window.dispatchEvent(new CustomEvent('cardiosim:boot-stage', { detail: { stage: 'room' } }));
    // Reuse the page's image preloads instead of requesting each asset as an XHR blob.
    this.load.imageLoadType = 'HTMLImageElement';
    const assets = this.engine.config.assets;
    // Report real Phaser loader progress ONLY for initial essential room/patient images.
    const onProgress = (value: number) => {
      window.dispatchEvent(new CustomEvent('cardiosim:room-preload-progress', { detail: { value } }));
    };
    const onLoadError = (file: { key?: string }) => {
      if (file?.key === 'room' || file?.key === 'patient') {
        window.dispatchEvent(new CustomEvent('cardiosim:boot-stage', { detail: { stage: 'asset-failed' } }));
      }
    };
    const cleanupPreloadListeners = () => {
      this.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
    };
    this.load.on(Phaser.Loader.Events.PROGRESS, onProgress);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
    this.load.once(Phaser.Loader.Events.COMPLETE, cleanupPreloadListeners);
    // Only block first render on the preloaded base room and patient layers.
    this.load.image('room', assets.room);
    this.load.image('patient', assets.patient);
    if (assets.patientCritical && assets.patientCritical !== assets.patient) {
      this.load.image('patient-critical', assets.patientCritical);
    }
    if (assets.patientSupport) {
      this.load.image('patient-bed', assets.patientSupport.bed);
      this.load.image('patient-pillow', assets.patientSupport.pillow);
      // Case 2 renders the male rig over the shared base portrait; preload its
      // compact parts so frame 1 already shows the male patient.
      if (this.isMalePatient()) this.queuePatientRigImages();
    }
  }

  private loadDeferredRoomAssets() {
    if (this.deferredPhase !== 'idle' || !this.sys.isActive()) return;
    this.deferredPhase = 'loading';
    const assets = this.engine.config.assets;
    if (!this.textures.exists('clinic-sky')) this.load.image('clinic-sky', ASSETS.clinicMotion.bgSkyClouds);
    if (!this.textures.exists('clinic-curtain-l')) this.load.image('clinic-curtain-l', ASSETS.clinicMotion.bgCurtainLeft);
    if (!this.textures.exists('clinic-curtain-r')) this.load.image('clinic-curtain-r', ASSETS.clinicMotion.bgCurtainRight);
    if (assets.patientSupport && !this.patientRigActive) this.queuePatientRigImages();
    for (const tool of this.engine.config.tools) {
      const illustration = toolIllustrationTexture(tool.id);
      if (illustration && !this.textures.exists(`tool-illustrated-${tool.id}`)) {
        this.load.image(`tool-illustrated-${tool.id}`, illustration);
      }
      if (tool.sprite && !this.textures.exists(`tool-${tool.id}`)) {
        this.load.image(`tool-${tool.id}`, tool.sprite);
      }
      if (tool.visual?.contactSprite && !this.textures.exists(`tool-contact-${tool.id}`)) {
        this.load.image(`tool-contact-${tool.id}`, tool.visual.contactSprite);
      }
    }
    const finish = () => {
      this.onDeferredLoadComplete = undefined;
      this.deferredPhase = 'done';
      if (!this.sys.isActive()) return;
      if (!this.daylight) this.daylight = createDaylight(this, this.engine.config.presentation!.background);
      if (assets.patientSupport && !this.patientRigActive && this.textures.exists('pb-face') && this.textures.exists('pb-topwear')) {
        this.buildSeparatedPatientRig();
      }
      if (this.ecgPhase === 'queued' || (this.engine.mission.current.kind === 'placement' && window.innerWidth > 760)) {
        this.startECGLoad();
      }
    };
    if (this.load.totalToLoad === 0) {
      finish();
      return;
    }
    this.onDeferredLoadComplete = finish;
    this.load.once(Phaser.Loader.Events.COMPLETE, finish);
    this.load.start();
  }

  private startECGLoad() {
    if (this.ecgPhase === 'loading' || this.ecgPhase === 'done' || !this.sys.isActive()) return;
    if (this.deferredPhase === 'loading' || this.load.isLoading()) {
      this.ecgPhase = 'queued';
      return;
    }
    this.ecgPhase = 'loading';
    const assets = this.engine.config.assets;
    if (!this.textures.exists('ecg-leads')) this.load.image('ecg-leads', assets.ecgLeads);
    if (!this.textures.exists('ecg-chest')) this.load.image('ecg-chest', assets.ecgChest);
    for (const target of this.engine.config.ecg.targets) {
      if (target.art && !this.textures.exists(`ecg-electrode-${target.id}`)) {
        this.load.image(`ecg-electrode-${target.id}`, electrodeArt(target.art.color));
        this.load.image(`ecg-placed-${target.id}`, placedElectrodeArt(target.art.color));
      }
      if (!this.textures.exists(`ecg-socket-${target.id}`)) {
        this.load.image(`ecg-socket-${target.id}`, leadSocketArt(target.art?.color));
      }
    }
    for (const item of ecgPreparationArt) {
      if (!this.textures.exists(`ecg-prep-${item.id}`)) this.load.image(`ecg-prep-${item.id}`, item.sprite);
    }
    const finish = () => {
      this.onECGLoadComplete = undefined;
      this.ecgPhase = 'done';
      if (this.sys.isActive() && this.engine.mission.current.kind === 'placement' && window.innerWidth > 760 && !this.ecgBoard) {
        this.makeECGBoard();
      }
    };
    if (this.load.totalToLoad === 0) {
      finish();
      return;
    }
    this.onECGLoadComplete = finish;
    this.load.once(Phaser.Loader.Events.COMPLETE, finish);
    this.load.start();
  }

  private ensureECGBoard() {
    if (this.ecgBoard) return;
    if (this.ecgPhase === 'done') this.makeECGBoard();
    else this.startECGLoad();
  }

  create() {
    this.createToolTextures();
    const assets = this.engine.config.assets;
    // Extend the room beyond the logical play area so camera framing never
    // exposes empty canvas edges on wide or portrait displays.
    const layout = this.engine.config.presentation!;
    this.add.image(layout.background.x, layout.background.y, 'room').setDisplaySize(layout.background.width, layout.background.height);
    if (this.textures.exists('clinic-sky')) this.daylight = createDaylight(this, layout.background);
    this.dustMotes = [];
    for (let i = 0; i < 8; i += 1) {
      const bx = 360 + i * 74;
      const by = 140 + (i % 4) * 58;
      const mote = this.add.circle(bx, by, 2.2 + (i % 3) * 0.8, 0xfff8dc, 0.28).setDepth(3);
      this.dustMotes.push({ shape: mote, baseX: bx, baseY: by, speed: 0.45 + (i % 3) * 0.2, phase: i * 1.1 });
    }
    const body = layout.patient;
    // Support layers share the patient's registration and stay above background window effects.
    if (assets.patientSupport) {
      this.drawBedFloorCompletion();
      this.add.image(body.x, body.y, 'patient-bed').setDisplaySize(body.width, body.height).setDepth(5);
      this.add.image(body.x, body.y, 'patient-pillow').setDisplaySize(body.width, body.height).setDepth(5);
    }
    this.patient = this.add.image(body.x, body.y, 'patient').setDisplaySize(body.width, body.height).setDepth(5);
    this.patientBaseScale = { x: this.patient.scaleX, y: this.patient.scaleY };
    const criticalKey = this.textures.exists('patient-critical') ? 'patient-critical' : 'patient';
    this.criticalPatient = this.add.image(body.x, body.y, criticalKey).setDisplaySize(body.width, body.height).setAlpha(0).setDepth(5);
    if (assets.patient === assets.patientCritical) this.criticalPatient.setTint(0xe4b5a8);
    if (assets.patientSupport && this.textures.exists('pb-face') && this.textures.exists('pb-topwear')) {
      this.buildSeparatedPatientRig();
    }
    this.graphics = this.add.graphics().setDepth(10);
    this.toolGhost = this.add.image(0, 0, '__WHITE').setDisplaySize(54, 54).setAlpha(.85).setDepth(30).setVisible(false);
    if (this.textures.exists('bedside-contact-shadow')) {
      this.toolShadow = this.add.image(0, 0, 'bedside-contact-shadow').setDepth(29).setVisible(false);
    }
    this.toolGhostLabel = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#edfff2', backgroundColor: '#244b42', padding: { x: 10, y: 7 }, resolution: 2 }).setOrigin(.5).setDepth(30).setVisible(false);
    this.label = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '13px', color: '#254c42', backgroundColor: '#f1f8ec', padding: { x: 10, y: 6 }, resolution: 2 }).setDepth(20);
    for (const hotspot of this.engine.hotspots.definitions) {
      const name = this.add.text(0, 0, hotspot.label, {
        fontFamily: 'sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#ffffff',
        padding: { x: 12, y: 8 }, resolution: 2,
      }).setOrigin(0).setDepth(14).setVisible(false);
      this.hotspotLabels.set(hotspot.id, name);
    }
    this.unsubscribeBus = this.engine.bus.subscribe(event => {
      this.showInteractionFeedback(event.interaction);
      if (event.interaction?.phase === 'completed' && this.engine.mission.current.id === 'ABC_ASSESSMENT') {
        const { width, height } = this.game.canvas;
        if (width > height && isPhone(width, height) && height <= 390) this.queueResize();
      }
      if (!this.reduceMotion && event.type === 'ASSESSMENT_RECORDED' && event.detail === 'history') {
        this.replyMotion.start(this.motion.time, this.engine.config.id.includes('case-02') ? 2100 : 4050);
      }
      if (!this.reduceMotion && (event.type === 'QUESTION_ASKED' || (event.type === 'WRONG_ACTION' && event.detail.startsWith('ask-')))) {
        this.replyMotion.start(this.motion.time, 1600);
      }
      if (event.type === 'TOOL_DRAG_STARTED') {
        this.lastDragPoint = undefined;
        this.lastDraggedTool = event.detail;
      }
      if ((event.type === 'TOOL_DRAG_CANCELLED' || (event.type === 'TOOL_DRAG_ENDED' && event.detail === 'cancelled'))
        && this.lastDragPoint && this.lastDraggedTool) {
        this.returnTool(this.lastDraggedTool, this.lastDragPoint);
      }
      if (event.interaction && event.interaction.phase !== 'started' && event.interaction.toolId && event.interaction.point) {
        this.returnTool(event.interaction.toolId, event.interaction.point);
      }
      if (event.type === 'MISSION_CHANGED') {
        if (this.engine.mission.current.id !== 'PATIENT_INFORMATION') this.replyMotion.clear();
        if (event.detail === 'PATIENT_STABILIZED' && !this.reduceMotion) {
          this.comfort();
        }
        this.syncMissionView();
      }
      if (['ECG_PREPARATION_COMPLETED','ECG_CONFIRMED','ECG_LEAD_REMOVED','ECG_LEAD_PLACED','ECG_DROP_CANCELLED'].includes(event.type) || event.type==='WRONG_ACTION' && this.engine.mission.current.kind==='placement') this.syncLeadPositions(event.type !== 'ECG_CONFIRMED', event.type === 'WRONG_ACTION');
    });
    const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.reduceMotion = reducedMotion();
    const onMotionPreferenceChange = () => this.syncMotionPreference();
    motionPreference?.addEventListener?.('change', onMotionPreferenceChange);
    const preferenceObserver = new MutationObserver(onMotionPreferenceChange);
    preferenceObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeBus?.(); this.unsubscribeBus = undefined;
      preferenceObserver.disconnect();
      motionPreference?.removeEventListener?.('change', onMotionPreferenceChange);
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.engine.mission.current.kind === 'interaction' && this.cameraMatchesCanvas()) this.engine.useAt(this.gamePointToWorld(pointer.x, pointer.y));
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.engine.mission.current.kind === 'placement' && pointer.getDistance() < 12 && over.length === 0 && this.engine.ecg.selected && this.cameraMatchesCanvas()) this.place(this.engine.ecg.selected, this.gamePointToWorld(pointer.x, pointer.y));
    });
    this.input.on('drag', (pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.Container, x: number, y: number) => {
      if (!this.engine.paused && this.pressedOnCanvas(pointer) && this.cancelledLead !== object.name) {
        if (this.heldLead !== object.name) {
          this.tweens.killTweensOf(object);
          this.leadPorts.get(object.name)?.setVisible(true);
          this.dressLead(object, true);
          (object.getByName('lead-label') as Phaser.GameObjects.Text).setPosition(0, -22);
        }
        this.heldLead = object.name;
        this.carryLead(pointer, object, x, y);
        this.leadLayer?.bringToTop(object);
      }
    });
    this.input.on('dragstart', () => { this.cancelledLead = undefined; });
    this.input.on('dragend', (pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.Container) => {
      if (this.cancelledLead === object.name) { this.cancelledLead = undefined; this.queueResize(); return; }
      const at = this.leadDrop ?? this.gamePointToWorld(pointer.x, pointer.y);
      this.heldLead = undefined;
      this.leadDrop = undefined;
      this.leadCatch = undefined;
      this.leadShadow?.setVisible(false);
      object.setRotation(0);
      if (this.pressedOnCanvas(pointer) && this.cameraMatchesCanvas()) {
        this.place(object.name, at);
        if (!this.engine.ecg.placed.has(object.name) && !this.engine.paused) playCue('return');
      } else this.syncLeadPositions(false);
      this.queueResize();
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, this.frameFromCanvas);
    const host = this.game.canvas.parentElement;
    if (host && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.queueResize());
      this.resizeObserver.observe(host);
      host.closest('.storybook-game')?.querySelectorAll('.mission-panel, .monitor')
        .forEach(element => this.resizeObserver?.observe(element));
    }
    window.addEventListener('resize', this.queueResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.resizeObserver?.disconnect();
      this.resizeObserver = undefined;
      window.removeEventListener('resize', this.queueResize);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.frameFromCanvas);
      if (this.onDeferredLoadComplete) this.load.off(Phaser.Loader.Events.COMPLETE, this.onDeferredLoadComplete);
      if (this.onECGLoadComplete) this.load.off(Phaser.Loader.Events.COMPLETE, this.onECGLoadComplete);
      if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = 0;
    });
    this.queueResize();
    // The camera guard requires RUNNING, which Phaser sets only after create() returns.
    this.events.once(Phaser.Scenes.Events.CREATE, () => this.applyCameraFrame());
    // Only the first fully drawn room may expose the HUD, monitor and start controls.
    this.events.once(Phaser.Scenes.Events.RENDER, () => {
      window.dispatchEvent(new CustomEvent('cardiosim:boot-stage', { detail: { stage: 'ready' } }));
      this.game.canvas.closest('#root')?.removeAttribute('inert');
      window.dispatchEvent(new Event('cardiosim:room-ready'));
      whenIdle(() => void warmPanels(), 1200);
      this.loadDeferredRoomAssets();
    });
  }

  /** Phaser also hears presses on the HTML panels above the room; those must not reach the leads underneath. */
  private pressedOnCanvas(pointer: Phaser.Input.Pointer) {
    return pointer.downElement === this.game.canvas;
  }

  /**
   * Slices seamless sub-regions directly from the composite 'patient' artwork
   * using RML alpha masks so chest, sleeves, hands, and neck share zero internal seams.
   */
  private extractFromPatient(
    outKey: string,
    masks: ReadonlyArray<{ texKey: string; rx: number; ry: number; rw: number; rh: number }>,
  ): boolean {
    if (this.textures.exists(outKey)) this.textures.remove(outKey);
    const patientSrc = this.textures.get('patient')?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
    if (!patientSrc || !('width' in patientSrc) || !patientSrc.width || !patientSrc.height) return false;
    const w = patientSrc.width;
    const h = patientSrc.height;
    const canvasTex = this.textures.createCanvas(outKey, w, h);
    if (!canvasTex) return false;
    const ctx = canvasTex.getContext();
    ctx.clearRect(0, 0, w, h);
    let drewMask = false;
    for (const part of masks) {
      const partSrc = this.textures.get(part.texKey)?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
      if (!partSrc) continue;
      const dx = ((part.rx * 2 - suppliedPatientFrame.left) / suppliedPatientFrame.width) * w;
      const dy = ((part.ry * 2 - suppliedPatientFrame.top) / suppliedPatientFrame.height) * h;
      const dw = ((part.rw * 2) / suppliedPatientFrame.width) * w;
      const dh = ((part.rh * 2) / suppliedPatientFrame.height) * h;
      // Double-stamp mask alpha to keep crisp contour lines without dilating into background pillow pixels.
      ctx.drawImage(partSrc, dx, dy, dw, dh);
      ctx.drawImage(partSrc, dx, dy, dw, dh);
      drewMask = true;
    }
    if (!drewMask) {
      this.textures.remove(outKey);
      return false;
    }
    ctx.globalCompositeOperation = 'source-in';
    ctx.drawImage(patientSrc, 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    canvasTex.refresh();
    return true;
  }

  /**
   * Build anatomical separated patient layers from RML coordinates (1920x1080 = 0.5x of 3840x2160 PSD)
   * so only the chest & forearms rise/expand gently on inhale while the bed, pillow, and head never rubber-squash together.
   */
  private buildSeparatedPatientRig() {
    this.patientEyeLayers = [];
    this.patientEyelashLayers = [];
    this.patientBrowLayers = [];
    this.patientTintableParts = [];
    const rmlToWorld = (800 / suppliedPatientFrame.width) * 2;
    const toWorldCenter = (rx: number, ry: number, rw: number, rh: number) => {
      const topLeft = suppliedPatientPoint({ x: rx * 2, y: ry * 2 });
      return {
        x: topLeft.x + (rw * rmlToWorld) / 2,
        y: topLeft.y + (rh * rmlToWorld) / 2,
        w: rw * rmlToWorld,
        h: rh * rmlToWorld,
      };
    };
    const patientLayout = this.engine.config.presentation!.patient;

    // 1) Blanket stays planted on the mattress behind torso & hands
    const hasUnifiedBlanket = this.extractFromPatient('patient-unified-blanket', [
      { texKey: 'pb-blanket', rx: 724, ry: 494, rw: 726, rh: 433 },
    ]);
    if (hasUnifiedBlanket) {
      this.patientBlanketLayer = this.add.image(patientLayout.x, patientLayout.y, 'patient-unified-blanket')
        .setDisplaySize(patientLayout.width, patientLayout.height)
        .setDepth(5);
    } else {
      const blanketRect = toWorldCenter(724, 494, 726, 433);
      this.patientBlanketLayer = this.add.image(blanketRect.x, blanketRect.y, 'pb-blanket')
        .setDisplaySize(blanketRect.w, blanketRect.h)
        .setDepth(5);
    }

    if (meshSupported()) {
      this.buildBendingPatient(rmlToWorld);
      this.patient?.setAlpha(0);
      this.criticalPatient?.setAlpha(0);
      this.patientRigActive = true;
      return;
    }

    // 2) Chest + both arms + hands pivoted together at lower sternum (rx 810, ry 495)
    const chestPivot = suppliedPatientPoint({ x: 810 * 2, y: 495 * 2 });
    const chestContainer = this.add.container(chestPivot.x, chestPivot.y).setDepth(5);
    const hasUnifiedTorso = this.extractFromPatient('patient-unified-torso', [
      { texKey: 'pb-neck', rx: 739, ry: 316, rw: 81, rh: 76 },
      { texKey: 'pb-topwear', rx: 704, ry: 365, rw: 246, rh: 213 },
      { texKey: 'pb-handwear', rx: 705, ry: 371, rw: 297, rh: 249 },
    ]);
    if (hasUnifiedTorso) {
      const torsoImg = this.add.image(
        patientLayout.x - chestPivot.x,
        patientLayout.y - chestPivot.y,
        'patient-unified-torso',
      ).setDisplaySize(patientLayout.width, patientLayout.height);
      chestContainer.add(torsoImg);
    } else {
      const makeChestPart = (key: string, rx: number, ry: number, rw: number, rh: number, tintable = false) => {
        const rect = toWorldCenter(rx, ry, rw, rh);
        const img = this.add.image(rect.x - chestPivot.x, rect.y - chestPivot.y, key).setDisplaySize(rect.w, rect.h);
        chestContainer.add(img);
        if (tintable) this.patientTintableParts.push(img);
        return img;
      };
      makeChestPart('pb-neck', 739, 316, 81, 76, true);
      makeChestPart('pb-topwear', 704, 365, 246, 213, false);
      makeChestPart('pb-handwear', 705, 371, 297, 249, false);
    }
    this.patientChestGroup = chestContainer;
    this.patientChestBase = { x: chestPivot.x, y: chestPivot.y };

    // 3) Head group pivoted at neck joint (rx 776, ry 326) above torso collar
    const headPivot = suppliedPatientPoint({ x: 776 * 2, y: 326 * 2 });
    const headContainer = this.add.container(headPivot.x, headPivot.y).setDepth(5);
    const makeHeadPart = (key: string, dx: number, dy: number, rw: number, rh: number, tintable = false) => {
      const cx = (dx + rw / 2) * rmlToWorld;
      const cy = (dy + rh / 2) * rmlToWorld;
      const img = this.add.image(cx, cy, key).setDisplaySize(rw * rmlToWorld, rh * rmlToWorld);
      headContainer.add(img);
      if (tintable) this.patientTintableParts.push(img);
      return img;
    };
    const isMalePatient = this.isMalePatient();
    if (isMalePatient) makeHeadPart('pb-back-hair', -76, -66, 50, 94);
    else makeHeadPart('pb-back-hair', -69, -99, 150, 154, false);
    makeHeadPart('pb-ears', -50, -20, 31, 45, true);
    makeHeadPart('pb-face', -68, -104, 141, 159, true);
    const whiteR = makeHeadPart('pb-eyewhite-r', -4, -22, 28, 13);
    const whiteL = makeHeadPart('pb-eyewhite-l', 42, -29, 21, 14);
    const irisR = makeHeadPart('pb-irides-r', -2, -21, 26, 13);
    const irisL = makeHeadPart('pb-irides-l', 41, -29, 22, 16);
    this.patientEyeLayers.push(...[whiteR, whiteL, irisR, irisL].map((img, index) => ({
      img, baseScaleY: img.scaleY, x: img.x,
      // A tiny shift inside each iris's own width, leaving the eye whites fixed.
      glance: index >= 2 ? img.displayWidth * .075 : 0,
    })));
    const lashR = makeHeadPart('pb-eyelash-r', -14, -31, 41, 24);
    const lashL = makeHeadPart('pb-eyelash-l', 44, -33, 22, 12);
    this.patientEyelashLayers.push({ img: lashR, baseScaleY: lashR.scaleY }, { img: lashL, baseScaleY: lashL.scaleY });
    makeHeadPart('pb-nose', 36, -33, 19, 42, true);
    const mouthImg = makeHeadPart('pb-mouth', 12, 11, 47, 19);
    this.patientMouthLayer = { img: mouthImg, baseScaleX: mouthImg.scaleX, baseScaleY: mouthImg.scaleY, baseY: mouthImg.y };
    if (isMalePatient) makeHeadPart('pb-facial', -44, -12, 118, 72);
    const browR = isMalePatient ? makeHeadPart('pb-eyebrow-r', -16, -48, 46, 26) : makeHeadPart('pb-eyebrow-r', -11, -42, 38, 17);
    const browL = isMalePatient ? makeHeadPart('pb-eyebrow-l', 37, -52, 32, 24) : makeHeadPart('pb-eyebrow-l', 41, -47, 25, 15);
    this.patientBrowLayers.push({ img: browR, baseY: browR.y }, { img: browL, baseY: browL.y });
    if (isMalePatient) makeHeadPart('pb-front-hair', -80, -120, 152, 130);
    else {
      makeHeadPart('pb-front-hair', -50, -105, 118, 102, false);
      makeHeadPart('pb-headwear', -45, -101, 112, 96, false);
    }
    this.patientHeadGroup = headContainer;
    this.patientHeadBase = { x: headPivot.x, y: headPivot.y };
    this.patientFx = new PatientFx(this, headContainer, rmlToWorld);

    this.patient?.setAlpha(0);
    this.criticalPatient?.setAlpha(0);
    this.patientRigActive = true;
  }

  /**
   * The patient as bending art. It is drawn into a canvas texture so the room's own camera,
   * depth and tools treat it like any other picture.
   */
  private buildBendingPatient(rmlToWorld: number) {
    const parts = PATIENT_PARTS[this.isMalePatient() ? 'male' : 'female'].map(part => ({
      ...part,
      image: part.id === 'mouth-gap' ? paintMouthGap() : this.textures.get(`pb-${part.id}`).getSourceImage() as HTMLImageElement,
    }));
    const { x, y, width, height } = PATIENT_BOUNDS;
    const topLeft = suppliedPatientPoint({ x: x * 2, y: y * 2 });
    if (this.textures.exists('patient-mesh')) this.textures.remove('patient-mesh');
    // Phaser would ask for a canvas it can read back; this one is only ever drawn, so it may stay on the graphics chip.
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    canvas.getContext('2d');
    this.textures.addCanvas('patient-mesh', canvas);
    const image = this.add.image(topLeft.x, topLeft.y, 'patient-mesh').setOrigin(0).setDisplaySize(width * rmlToWorld, height * rmlToWorld).setDepth(5);
    const mesh = new MeshFigure(parts);
    this.patientMesh = { figure: new PatientFigure(), mesh, image, density: 0, drawn: '' };
    // Sweat and breath hang on an empty container that follows the drawn head.
    const headPivot = suppliedPatientPoint({ x: 776 * 2, y: 326 * 2 });
    const head = this.add.container(headPivot.x, headPivot.y).setDepth(5);
    this.patientHeadBase = { x: headPivot.x, y: headPivot.y };
    this.patientFx = new PatientFx(this, head, rmlToWorld);
    this.patientMeshHead = head;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { mesh.destroy(); this.patientMesh = undefined; this.patientMeshHead = undefined; });
  }

  private drawBendingPatient(pose: PatientPose) {
    const bending = this.patientMesh;
    if (!bending) return;
    const { figure, mesh, image } = bending;
    const rmlToWorld = (800 / suppliedPatientFrame.width) * 2;
    // Half again as sharp as the screen shows it, in steps, so a slow camera move does not resize it every frame.
    const density = Math.min(2, Math.max(.75, Math.ceil(rmlToWorld * this.cameras.main.zoom * 6) / 4));
    const state = this.reduceMotion ? `${density}/${pose.distress}/${pose.skin}` : '';
    if (state && state === bending.drawn) return;
    figure.set(pose, this.reduceMotion);
    const texture = this.textures.get('patient-mesh') as Phaser.Textures.CanvasTexture;
    if (density !== bending.density) {
      bending.density = density;
      texture.setSize(Math.round(PATIENT_BOUNDS.width * density), Math.round(PATIENT_BOUNDS.height * density));
      image.setTexture('patient-mesh').setDisplaySize(PATIENT_BOUNDS.width * rmlToWorld, PATIENT_BOUNDS.height * rmlToWorld);
    }
    // A lost graphics context leaves the last picture up until it returns.
    if (!mesh.draw(texture.context, figure, PATIENT_BOUNDS)) return;
    texture.refresh();
    bending.drawn = state;
    const [x, y] = figure.headPoint(0, -30), [bx] = figure.headPoint(0, -90);
    this.patientMeshHead?.setPosition(this.patientHeadBase.x + (x - 776) * rmlToWorld, this.patientHeadBase.y + (y - 296) * rmlToWorld)
      .setRotation(Math.atan2(bx - x, 60));
  }

  /**
   * Completes the lower caster wheel housing, footboard corner, and soft floor shadow
   * just below the 1080p RML crop edge so the bed never ends in a flat cut.
   */
  private drawBedFloorCompletion() {
    const p = (rx: number, ry: number) => suppliedPatientPoint({ x: rx * 2, y: ry * 2 });
    const poly = (g: Phaser.GameObjects.Graphics, pts: Point[], fill?: { color: number; alpha: number }, stroke?: { width: number; color: number; alpha?: number }) => {
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.closePath();
      if (fill) { g.fillStyle(fill.color, fill.alpha); g.fillPath(); }
      if (stroke) { g.lineStyle(stroke.width, stroke.color, stroke.alpha ?? 1); g.strokePath(); }
    };
    const g = this.add.graphics().setDepth(4);

    // Align contacts to the base of the painted wheel and the two extensions below.
    groundBed(this, p(506, 934), p(1063, 1108), p(1350, 1103));

    // Left cropped piece (RML ry 1079.3): sloped chassis beam (964..1018) joining round caster cover (1018..1108)
    poly(g, [
      p(963.5, 1078.5),
      p(1108.5, 1078.5),
      p(1103, 1091),
      p(1089, 1101),
      p(1067, 1105),
      p(1042, 1103),
      p(1022, 1095),
      p(1002, 1095),
      p(987, 1092),
    ], { color: 0x79808d, alpha: 1 });

    // Lighter metallic inner wheel hub disk continuing from rx 1018..1055
    poly(g, [
      p(1018, 1078.5),
      p(1054, 1078.5),
      p(1052, 1093),
      p(1038, 1098),
      p(1024, 1093),
    ], { color: 0xa4aab3, alpha: 1 });

    // Subtle dark caster tire edge tucked directly beneath the housing
    const tire = p(1063, 1103);
    g.fillStyle(0x4b5561, 1);
    g.fillEllipse(tire.x, tire.y, 22, 8);
    g.lineStyle(1.4, 0x262e35, 1);
    g.strokeEllipse(tire.x, tire.y, 22, 8);

    // Crisp outer contour lines matching left chassis slope & round wheel cover arc (without top seam stroke)
    g.lineStyle(2.1, 0x262a2e, 1);
    g.beginPath();
    const lc = [p(964.5, 1079), p(987, 1092), p(1002, 1095), p(1022, 1095), p(1042, 1103), p(1067, 1105), p(1089, 1101), p(1103, 1091), p(1108, 1079)];
    g.moveTo(lc[0].x, lc[0].y);
    for (let i = 1; i < lc.length; i++) g.lineTo(lc[i].x, lc[i].y);
    g.strokePath();

    // Footboard cropped bottom tip (RML rx 1315..1393, ry 1079.3 -> rounded corner at ~1102)
    // Left beveled grey trim (rx 1315..1352)
    poly(g, [
      p(1315, 1078.5),
      p(1353, 1078.5),
      p(1349, 1101),
      p(1335, 1102),
      p(1318, 1095),
      p(1314.5, 1087),
    ], { color: 0xb4c0cc, alpha: 1 });

    // Right white side panel (rx 1352..1393)
    poly(g, [
      p(1352, 1078.5),
      p(1393, 1078.5),
      p(1382, 1097),
      p(1372, 1102),
      p(1349, 1101),
    ], { color: 0xf8fafc, alpha: 1 });

    // Diagonal blue stripe continuation matching #a6bdd7 slope (-0.60)
    poly(g, [
      p(1353, 1078.5),
      p(1367, 1078.5),
      p(1357, 1095),
      p(1350, 1095),
    ], { color: 0xa6bdd7, alpha: 0.96 });

    // Inner seam line at ~rx 1352 fading near rounded corner + outer #32383e contour
    g.lineStyle(1.4, 0x5c6b78, 0.75);
    g.beginPath();
    const seam0 = p(1352, 1079), seam1 = p(1349, 1098);
    g.moveTo(seam0.x, seam0.y); g.lineTo(seam1.x, seam1.y);
    g.strokePath();

    g.lineStyle(2.1, 0x30363c, 1);
    g.beginPath();
    const fc = [p(1315.2, 1079), p(1314.5, 1087), p(1318, 1095), p(1335, 1102), p(1349, 1101), p(1372, 1102), p(1382, 1097), p(1392.8, 1079)];
    g.moveTo(fc[0].x, fc[0].y);
    for (let i = 1; i < fc.length; i++) g.lineTo(fc[i].x, fc[i].y);
    g.strokePath();
  }

  /** Convert browser client coordinates into the active Phaser camera's world. */
  clientToWorld(clientX: number, clientY: number): Point | null {
    const bounds = this.game.canvas.getBoundingClientRect();
    // The old camera frame is deliberately held during a drag. If the room
    // rotates underneath it, release without scoring against stale coordinates.
    if (!this.cameraMatchesCanvas(bounds)) return null;
    // The room canvas extends beneath the HUD; dropping on UI cancels the drag.
    if (document.elementFromPoint(clientX,clientY)?.closest(ROOM_UI_OCCLUDERS)) return null;
    if (clientX < bounds.left || clientY < bounds.top || clientX > bounds.right || clientY > bounds.bottom) return null;
    return clientToWorld({x:clientX,y:clientY},this.cameraWorldView,bounds);
  }

  /** Kept as a call-site alias while React's drag handlers use the shared mapping. */
  screenPoint(clientX: number, clientY: number): Point | null { return this.clientToWorld(clientX, clientY); }

  /** Convert world points through the same camera view used by pointer input. */
  worldToClient(point: Point): Point {
    const bounds = this.game.canvas.getBoundingClientRect();
    return worldToClient(point,this.cameraWorldView,bounds);
  }

  private readonly queueResize = () => {
    if (this.resizeFrame) return;
    this.resizeFrame = requestAnimationFrame(() => {
      this.resizeFrame = 0;
      const canvas = this.game.canvas;
      const bounds = canvas.parentElement?.getBoundingClientRect();
      if (!bounds || bounds.width < 1 || bounds.height < 1) return;
      if (canvas.width !== Math.floor(bounds.width) || canvas.height !== Math.floor(bounds.height)) {
        // A mobile resize may reach CSS before Phaser's parent-size poll.
        // Let RESIZE mode update the renderer, input bounds, and buffer together.
        this.scale.getParentBounds();
        this.scale.refresh(); // Emits RESIZE and frames the camera from the new buffer.
      } else {
        // HUD and panel layout can affect the framing without resizing the canvas.
        this.frameFromCanvas();
      }
    });
  };

  private readonly frameFromCanvas = () => this.applyCameraFrame();

  private cameraMatchesCanvas(bounds = this.game.canvas.getBoundingClientRect()) {
    const canvas = this.game.canvas;
    return this.cameraViewport.width === canvas.width && this.cameraViewport.height === canvas.height &&
      canvas.width === Math.floor(bounds.width) && canvas.height === Math.floor(bounds.height);
  }

  private gamePointToWorld(x: number, y: number): Point {
    const view = this.cameraWorldView;
    return { x: view.x + x / Math.max(1, this.cameraViewport.width) * view.width, y: view.y + y / Math.max(1, this.cameraViewport.height) * view.height };
  }

  private applyCameraFrame(width = this.game.canvas.width, height = this.game.canvas.height) {
    if (!this.sys.isActive() || this.engine.tools.dragging || this.heldLead) return;
    width = Math.max(1, width);
    height = Math.max(1, height);
    const kind = this.engine.mission.current.kind;
    const portrait = isPhone(width, height);
    // Portrait uses a vertical bedside close-up; desktop keeps the patient,
    // monitor and entire bed base/wheels inside one camera frame.
    const zoom = portrait
      ? height / 720
      : kind === 'placement'
        ? Math.min(width / 1000, height / 720)
        : Math.min(width / 1140, height / 830);
    const frame = this.engine.config.presentation!.camera;
    const center = kind === 'placement' ? frame.procedureCenter : kind === 'transition' ? frame.transitionCenter : frame.center;
    const sideDockedDecision = kind === 'decision' && window.innerWidth >= 1120;
    let centerX = center.x + (sideDockedDecision ? 165 : 0) + this.talkZoom * (portrait ? -25 : 120);
    let centerY = center.y + (!portrait && kind !== 'placement' ? 38 : 0);
    const crisis = this.engine.mission.current.id==='EMERGENCY_TRANSITION' && !this.reduceMotion
      ? Math.sin(Math.PI * Math.min(1,this.engine.mission.phaseElapsed/5000)) : 0;
    let appliedZoom = Phaser.Math.Clamp(zoom, .55, 1.35 * uiScale()) * (1 + this.talkZoom * (portrait ? .12 : .36) + crisis * .1);
    const root = this.game.canvas.closest('.storybook-game');
    if (root && !portrait && kind === 'placement') {
      const panel = (root.querySelector('.ecg-preparation-panel') ?? root.querySelector('.mission-panel.mode-procedure'))?.getBoundingClientRect();
      const monitor = root.querySelector('.monitor:not(.is-extended)')?.getBoundingClientRect();
      const canvas = this.game.canvas.getBoundingClientRect();
      if (canvas.width && panel?.width && monitor?.width) {
        const toCanvas = (value: number) => (value - canvas.left) * width / canvas.width;
        const fit = stationFrame(this.engine.config.ecg.layout.board, width, centerX, appliedZoom,
          // A tall tablet keeps the panel under the board, not beside it.
          toCanvas(monitor.right), height > width * 1.2 ? width - 12 : toCanvas(panel.left));
        centerX = fit.centerX;
        appliedZoom = fit.zoom;
        if (canvas.height && height > width * 1.2) {
          // There the board rises until its lower tray clears the panel, with room for the tallest one (400px).
          const scale = height / canvas.height, { board } = this.engine.config.ecg.layout;
          const onScreen = (y: number) => (y - centerY) * appliedZoom + height / 2;
          const free = (Math.min(panel.top, panel.bottom - 400) - canvas.top - 10) * scale;
          centerY += liftAboveTray(Math.max(0, onScreen(board.y + board.height + 10) - free),
            onScreen(board.y - 9), (monitor.top - canvas.top) * scale) / appliedZoom;
        }
      }
    }
    if (root && kind === 'interaction') {
      const current = this.engine.mission.current;
      const style = getComputedStyle(root);
      const trayReserve = lengthPx(style.getPropertyValue('--game-tray-height'))
        + lengthPx(style.getPropertyValue('--game-tray-bottom'))
        + lengthPx(style.getPropertyValue('--game-safe-bottom'))
        + lengthPx(style.getPropertyValue('--game-field-reserve'));
      const targets = this.engine.hotspots.definitions.filter(target => this.engine.mission.current.objectives?.some(objective => objective.target === target.id));
      if (portrait && !this.talkZoom) {
        const fit = fitTargetsX(centerX, appliedZoom, width, targets);
        centerX = fit.centerX;
        appliedZoom = fit.zoom;
        const panel = root.querySelector('.mission-panel.mode-field')?.getBoundingClientRect();
        const monitor = root.querySelector('.monitor:not(.is-extended)')?.getBoundingClientRect();
        const canvas = this.game.canvas.getBoundingClientRect();
        if (panel?.height && monitor?.height && canvas.height && panel.top > monitor.bottom) {
          const toCanvas = (value: number) => (value - canvas.top) * height / canvas.height;
          const top = toCanvas(monitor.bottom), bottom = toCanvas(panel.top);
          centerY = examCenterY(centerY, appliedZoom, height, targets, top, bottom);
          // The whole face counts as a point to keep in view, between the vitals and the notes.
          const head = this.engine.hotspots.definitions.find(target => target.id === 'head');
          const face = head && { ...head, y: head.y - head.radius };
          const view = centerY, scaleNow = appliedZoom;
          const onScreen = (y: number) => (y - view) * scaleNow + height / 2;
          const covered = targets.some(target => onScreen(target.y) + 22 > bottom || onScreen(target.y) - 22 < top)
            || (face && onScreen(face.y) < top);
          const room = { left: 6, top, right: width - 6, bottom };
          const whole = covered && face ? fitTargetsIn(room, width, height, appliedZoom, [...targets, face]) : null;
          const open = whole && whole.zoom >= .42 ? whole : covered && fitTargetsIn(room, width, height, appliedZoom, targets);
          if (open) {
            centerX = open.centerX;
            centerY = open.centerY;
            appliedZoom = open.zoom;
          }
        }
      }
      const lowestTarget = Math.max(...targets.map(target => target.y + target.radius));
      const projectedBottom = (lowestTarget - centerY) * appliedZoom + height / 2;
      const safeBottom = height - trayReserve - 14;
      if (Number.isFinite(lowestTarget) && projectedBottom > safeBottom) {
        const hud = root.querySelector('.game-hud')?.getBoundingClientRect();
        const canvas = this.game.canvas.getBoundingClientRect();
        const highest = Math.min(...targets.map(target => (target.y - centerY) * appliedZoom + height / 2 - Math.max(22, target.radius * appliedZoom)));
        const shift = portrait || !hud?.height || !canvas.height ? projectedBottom - safeBottom
          : liftAboveTray(projectedBottom - safeBottom, highest, (hud.bottom - canvas.top) * height / canvas.height);
        centerY += shift / appliedZoom;
      }

      const shortAbc = current.id === 'ABC_ASSESSMENT' && portrait && width > height && height < 340;
      if (portrait && width > height && !shortAbc && current.id !== 'PATIENT_INFORMATION' && !this.talkZoom) {
        const canvas = this.game.canvas.getBoundingClientRect();
        const box = (selector: string) => root.querySelector(selector)?.getBoundingClientRect();
        const monitor = box('.monitor:not(.is-extended)'), hud = box('.game-hud .header-center');
        const tray = box('.toolbar'), notes = box('.mission-panel.mode-field');
        if (canvas.width && tray?.height) {
          const scale = width / canvas.width;
          const right = notes?.width ? (notes.left - canvas.left) * scale : width - 8;
          const bottom = (tray.top - canvas.top) * scale, hudBottom = ((hud?.bottom ?? 0) - canvas.top) * scale;
          const open = [{ left: 8, top: hudBottom, right, bottom }];
          // Below the vitals or beside them, whichever shows the patient larger.
          if (monitor?.width) {
            open[0].top = Math.max(hudBottom, (monitor.bottom - canvas.top) * scale);
            open.push({ left: (monitor.right - canvas.left) * scale, top: hudBottom, right, bottom });
          }
          const best = (shown: typeof targets) => open.map(room => fitTargetsIn(room, width, height, Math.max(.8, appliedZoom), shown))
            .reduce((kept, view) => view && (!kept || view.zoom > kept.zoom) ? view : kept, null);
          // Keep the patient's face in view while neighbouring points stay a finger apart.
          const face = this.engine.hotspots.definitions.filter(target => target.id === 'head');
          const whole = best([...targets, ...face]);
          const fit = whole && whole.zoom >= .5 ? whole : best(targets);
          if (fit) {
            centerX = fit.centerX;
            centerY = fit.centerY;
            appliedZoom = fit.zoom;
          }
        }
      }
      if ((current.id === 'PATIENT_INFORMATION' || shortAbc) && width > height && height <= 450 && !this.talkZoom) {
        // ABC is ordered. Keep the next required point (or the last recorded one)
        // in the bedside opening without moving any hotspot in world space.
        const steps = current.objectives ?? [];
        const next = steps.find(objective => !this.engine.mission.completed.has(objective.id)) ?? steps[steps.length - 1];
        const focus = shortAbc
          ? targets.find(target => target.id === next?.target)
          : targets.find(target => target.id === 'head');
        const canvas = this.game.canvas.getBoundingClientRect();
        const dock = root.querySelector('.toolbar')?.getBoundingClientRect();
        if (focus && canvas.width && canvas.height && dock?.height) {
          const targetX = canvas.left + ((focus.x - centerX) * appliedZoom + width / 2) * canvas.width / width;
          const radius = Math.max(22, focus.radius * appliedZoom);
          const headerBottom = Math.max(canvas.top, ...Array.from(root.querySelectorAll(
            '.game-hud .header-center, .game-hud .hud-utilities, .game-hud .hud-clock, .monitor:not(.is-extended)',
          ), node => {
            const bounds = node.getBoundingClientRect();
            const reach = radius * canvas.width / width;
            return bounds.height && targetX + reach > bounds.left && targetX - reach < bounds.right
              ? bounds.bottom : canvas.top;
          }));
          const top = (headerBottom - canvas.top) * height / canvas.height;
          const bottom = (dock.top - canvas.top) * height / canvas.height;
          const paddedRadius = Math.min(radius + 3, (bottom - top) / 2);
          if (paddedRadius >= 22) {
            // Position the whole patient, never a separate hit proxy over the HUD/monitor.
            const projected = (focus.y - centerY) * appliedZoom + height / 2;
            const visible = Phaser.Math.Clamp(projected, top + paddedRadius, bottom - paddedRadius);
            centerY += (projected - visible) / appliedZoom;
          }
        }
      }
    }
    // A tablet board covers the lower room, so the patient's face moves up above it.
    const board = !portrait && window.innerWidth < 1120 && kind === 'decision' && root?.querySelector<HTMLElement>('.mission-panel');
    if (board && board.offsetHeight && frame.contextFocus) {
      const { point, radius } = frame.contextFocus;
      const canvas = this.game.canvas.getBoundingClientRect();
      // Use the settled position. The entrance animation translates and scales the board
      // without triggering a resize when it finishes.
      const parent = board.offsetParent;
      const bounds = parent?.getBoundingClientRect();
      const boardTop = parent instanceof HTMLElement && bounds && parent.offsetHeight
        ? bounds.top + (parent.clientTop + board.offsetTop) * bounds.height / parent.offsetHeight
        : board.getBoundingClientRect().top;
      // The artwork extends below the head hotspot. Leave room for the chin as zoom changes.
      const safeBottom = (boardTop - canvas.top) * height / Math.max(1, canvas.height) - 10 - radius * appliedZoom;
      centerY += Math.max(0, (point.y + radius - centerY) * appliedZoom + height / 2 - safeBottom) / appliedZoom;
    }
    if (portrait && (kind === 'decision' || kind === 'placement') && frame.contextFocus) {
      const focus = frame.contextFocus;
      const safeBottom = (kind === 'placement' ? Math.min(340, Math.max(295, height * .37)) : Math.min(310, Math.max(265, height * .34))) - 12;
      const projectedBottom = (focus.point.y + focus.radius - centerY) * appliedZoom + height / 2;
      centerY += (projectedBottom - safeBottom) / appliedZoom;
    }
    if (portrait && kind === 'intro') {
      // Leave the middle of the upper third clear of the floating monitor and notes.
      centerX -= Math.min(90, width * .205) / appliedZoom;
      centerY += height * (width < 360 ? .105 : .125) / appliedZoom;
    }
    centerY -= this.talkZoom * (portrait ? 0 : 78);
    this.cameras.main.setViewport(0, 0, width, height).setZoom(appliedZoom).centerOn(centerX, centerY);
    this.cameraFrameSize = `${width}x${height}`;
    this.cameraViewport = { width, height };
    this.cameraWorldView = { x: centerX - width / appliedZoom / 2, y: centerY - height / appliedZoom / 2, width: width / appliedZoom, height: height / appliedZoom };
    const room = this.engine.config.presentation.background;
    const showMatte = needsRoomMatte(room, this.cameraWorldView);
    if (showMatte && !this.roomMatte) this.roomMatte = createRoomMatte(this, room);
    this.roomMatte?.setVisible(showMatte);
    const stage = this.game.canvas.parentElement?.parentElement;
    stage?.setAttribute('data-world-view', JSON.stringify(this.cameraWorldView));
  }

  private positionCanvasLabel(x: number, y: number) {
    const label = this.label;
    if (!label) return;
    const view = this.cameraWorldView;
    const padding = 10;
    const maxX = Math.max(view.x + padding, view.x + view.width - label.width - padding);
    const maxY = Math.max(view.y + padding, view.y + view.height - label.height - padding);
    label.setPosition(Phaser.Math.Clamp(x, view.x + padding, maxX), Phaser.Math.Clamp(y, view.y + padding, maxY));
  }

  setToolDragPoint(point: Point | null | undefined) {
    this.toolDragPoint = point;
    if (point) this.lastDragPoint = point;
  }

  private showInteractionFeedback(interaction?: InteractionEventData) {
    if (!interaction) return;
    if (interaction.phase === 'started') {
      this.activeInteraction = interaction;
      return;
    }
    this.activeInteraction = null;
    if (!interaction.point) return;
    const success = interaction.phase === 'completed';
    if (success) this.patientResponseAt = this.motion.time;
    else this.refusedAt = this.motion.time;
    const point = interaction.point;
    const color = success ? 0x4cb8eb : 0xf17d70;
    const ring = this.add.circle(point.x, point.y, 16, color, .12).setStrokeStyle(2.5, color, .82).setDepth(28);
    if (this.reduceMotion) ring.destroy();
    else this.tweens.add({ targets: ring, scale: success ? 2.3 : 1.9, alpha: 0, duration: success ? 520 : 380, ease: 'Sine.Out', onComplete: () => ring.destroy() });
    if (success && !this.reduceMotion) {
      for (let index = 0; index < 5; index++) {
        const angle = (Math.PI * 2 * index) / 5;
        const spark = this.add.circle(point.x, point.y, 2.5 + (index % 2), 0x9fe0fa, .9).setDepth(29);
        this.tweens.add({
          targets: spark,
          x: point.x + Math.cos(angle) * 24,
          y: point.y + Math.sin(angle) * 21,
          alpha: 0,
          scale: .25,
          duration: 400,
          ease: 'Cubic.Out',
          onComplete: () => spark.destroy(),
        });
      }
    }
  }

  private returnTool(id: string, point: Point) {
    if (this.reduceMotion || this.toolReturnsInPage) return;
    const token = document.querySelector<HTMLElement>(`[data-tool-id="${id}"] .tool-pad`);
    const illustrated = this.textures.exists(`tool-illustrated-${id}`);
    const texture = illustrated ? `tool-illustrated-${id}` : `tool-${id}`;
    if (!token || !this.textures.exists(texture)) return;
    const slot = token.getBoundingClientRect();
    const canvas = this.game.canvas.getBoundingClientRect();
    if (!slot.width || !slot.height || !canvas.width || !canvas.height) return;
    const start = this.worldToClient(point);
    const end = { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 };
    if (Math.hypot(end.x - start.x, end.y - start.y) < 40) return;
    const sprite = this.add.image(point.x, point.y, texture).setDepth(35);
    const ratio = sprite.height / sprite.width;
    const draw = (t: number) => {
      const pos = clientToWorld(returnArc(start, end, t), this.cameraWorldView, canvas);
      const w = (52 - 21 * t) / this.cameras.main.zoom;
      sprite.setPosition(pos.x, pos.y).setDisplaySize(w, w * ratio).setAlpha(1 - t * t);
    };
    draw(0);
    this.tweens.addCounter({ from: 0, to: 1, duration: 290, ease: 'Sine.InOut',
      onUpdate: tween => draw(tween.getValue() ?? 1), onComplete: () => sprite.destroy() });
  }

  private createToolTextures() {
    const drawCanvas = (key: string, paint: (ctx: CanvasRenderingContext2D) => void) => {
      if (this.textures.exists(key)) return;
      const canvasTex = this.textures.createCanvas(key, 128, 112);
      if (!canvasTex) return;
      const ctx = canvasTex.getContext();
      ctx.save();
      ctx.scale(2, 2);
      paint(ctx);
      ctx.restore();
      canvasTex.refresh();
    };

    drawCanvas('tool-interview', ctx => {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.fillStyle = '#e9f7ff';
      ctx.strokeStyle = '#3f6277';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(6, 10, 44, 32, 11);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(18, 41);
      ctx.lineTo(12, 51);
      ctx.lineTo(28, 41);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#5393b8';
      ctx.beginPath();
      ctx.moveTo(15, 21); ctx.lineTo(39, 21);
      ctx.moveTo(15, 29); ctx.lineTo(33, 29);
      ctx.stroke();
      ctx.fillStyle = '#ffd9e6';
      ctx.strokeStyle = '#3f6277';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(48, 15, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#c94f78';
      ctx.beginPath();
      ctx.moveTo(48, 11); ctx.lineTo(48, 19);
      ctx.moveTo(44, 15); ctx.lineTo(52, 15);
      ctx.stroke();
    });

    drawCanvas('tool-bp', ctx => {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.fillStyle = '#d9eef9';
      ctx.strokeStyle = '#3f6277';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(7, 13, 28, 32, 6);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#85b9d4';
      ctx.beginPath();
      ctx.moveTo(11, 22); ctx.lineTo(31, 22);
      ctx.moveTo(11, 29); ctx.lineTo(25, 29);
      ctx.stroke();
      ctx.strokeStyle = '#3f6277';
      ctx.beginPath();
      ctx.moveTo(35, 37); ctx.lineTo(44, 37); ctx.lineTo(47, 33); ctx.lineTo(47, 29);
      ctx.stroke();
      ctx.fillStyle = '#fffdf6';
      ctx.beginPath();
      ctx.arc(47, 19, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#eef8fd';
      ctx.beginPath();
      ctx.arc(47, 19, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d95c6e';
      ctx.beginPath();
      ctx.moveTo(47, 19); ctx.lineTo(52, 14);
      ctx.stroke();
      ctx.fillStyle = '#a9d4ea';
      ctx.strokeStyle = '#3f6277';
      ctx.beginPath();
      ctx.ellipse(47, 43, 6, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    drawCanvas('tool-spo2', ctx => {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.fillStyle = '#e6f5fc';
      ctx.strokeStyle = '#3f6277';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(10, 12, 44, 15, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c7e4f4';
      ctx.beginPath();
      ctx.roundRect(11, 27, 42, 16, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#173847';
      ctx.beginPath();
      ctx.roundRect(20, 15, 23, 10, 3);
      ctx.fill();
      ctx.fillStyle = '#6fe3b7';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SpO2', 31.5, 22.5);
      ctx.fillStyle = '#ff7d93';
      ctx.beginPath();
      ctx.arc(16, 34, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  playEmergencyImpact() {
    if (this.reduceMotion) return;
    this.cameras.main.shake(420, 0.0025);
  }

  private syncMotionPreference() {
    const reduced = reducedMotion();
    if (reduced === this.reduceMotion) return;
    this.reduceMotion = reduced;
    // Don't replay a half-finished reaction when motion is enabled again.
    this.replyMotion.clear();
    this.patientResponseAt = this.blinkStart = this.refusedAt = this.relievedAt = this.gaspAt = Number.NEGATIVE_INFINITY;
    if (reduced) {
      this.talkZoom = 0;
      this.cameras.main.shakeEffect.reset();
      for (const tween of this.tweens.getTweens()) tween.complete();
      if (!this.patientRigActive) {
        const critical = this.engine.patient.state.animation === 'critical';
        this.patient?.setAlpha(critical ? 0 : 1);
        this.criticalPatient?.setAlpha(critical ? 1 : 0);
      }
      if (this.ecgBoard && !this.heldLead) this.syncLeadPositions(false);
      this.leadPorts.forEach(port => port.setScale(1));
    }
    this.applyCameraFrame();
  }

  private place(id: string, point: Point) {
    if (!this.leads.has(id)) return;
    // The synchronous result event owns the only snap or return tween.
    if (this.engine.paused || this.engine.ecg.validated.has(id)) this.syncLeadPositions(false);
    else this.engine.placeLead(id, point);
  }

  /** The lead in the hand: above a fingertip, leaning into its swing, and drawn to any site it is close to. */
  private carryLead(pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.Container, x: number, y: number) {
    const finger = this.gamePointToWorld(pointer.x, pointer.y);
    const lift = pointer.wasTouch ? fingerLift / Math.max(.1, this.cameras.main.zoom) : 0;
    const free = (at: Point) => this.engine.ecg.targets.find(site => !this.engine.ecg.validated.has(site.id)
      && Math.hypot(at.x - site.x, at.y - site.y) <= site.snapRadius);
    let at = lift ? { x: finger.x, y: finger.y - lift } : finger;
    let site = free(at);
    if (!site && lift) { site = free(finger); if (site) at = finger; }
    const now = this.motion.time;
    // A lead lifted off a site starts inside it. That is not a catch.
    if (!this.leadCatch) { this.leadCatch = { site: site?.id }; playCue('tool-pickup'); }
    else if (this.leadCatch.site !== site?.id) {
      if (site) playCue('snap');
      this.leadCatch = { site: site?.id };
    }
    const speed = (at.x - (this.leadDrop?.x ?? at.x)) / Math.max(.008, (now - this.leadMovedAt) / 1000);
    this.leadSwing = this.leadSwing * .6 + speed * .4;
    this.leadMovedAt = now;
    this.leadDrop = at;
    const own = lift ? at : { x, y };
    const pull = site ? pullTowards(own, site, true) : { x: 0, y: 0 };
    object.setPosition(own.x + pull.x, own.y + pull.y);
  }

  /** Escape, or the game losing focus: the lead goes back and the rest of the press does nothing. */
  cancelLead() {
    const lead = this.heldLead ? this.leads.get(this.heldLead) : undefined;
    if (!lead) return;
    this.cancelledLead = this.heldLead;
    this.heldLead = this.leadDrop = this.leadCatch = undefined;
    this.leadShadow?.setVisible(false);
    lead.setRotation(0);
    this.engine.ecg.selected = null;
    this.engine.refresh();
    playCue('return');
    this.syncLeadPositions(true);
  }

  private swingLead(delta: number) {
    const lead = this.heldLead ? this.leads.get(this.heldLead) : undefined;
    if (!lead) { this.leadLean = { value: 0, speed: 0 }; this.leadLift = { value: 0, speed: 0 }; return; }
    if (this.motion.time - this.leadMovedAt > 50) this.leadSwing *= .8;
    const lean = this.reduceMotion ? 0 : leanFor(this.leadSwing), lift = this.leadCatch?.site ? .5 : 1;
    this.leadLean = this.reduceMotion ? { value: 0, speed: 0 } : stepSpring(this.leadLean, lean, delta / 1000, 170, 13);
    this.leadLift = this.reduceMotion ? { value: lift, speed: 0 } : stepSpring(this.leadLift, lift, delta / 1000, 420, 22);
    lead.setAngle(this.leadLean.value).setScale(1.08 + this.leadLift.value * .24);
    this.leadShadow?.setPosition(lead.x + 3, lead.y + 10 + this.leadLift.value * 9)
      .setScale(1 - this.leadLift.value * .18).setAlpha(.34 - this.leadLift.value * .12).setVisible(true);
  }

  private makeECGBoard() {
    const station = createECGStation(this, this.engine.config.ecg.layout, this.engine.ecg.targets.length);
    this.ecgBoard = station.panel;
    this.leadTally = station.tally;
    this.leadLayer = this.add.container(0, 0).setDepth(13);
    this.leadShadow = this.add.ellipse(0, 0, 27, 12, 0x12395c).setDepth(12.9).setVisible(false);
    this.leadGuides = this.add.graphics().setDepth(11.5);
    this.leadWires = createCables(this, this.engine.ecg, this.engine.config.ecg.layout);
    this.engine.ecg.targets.forEach((target, index) => {
      const placed = this.engine.ecg.placed.has(target.id);
      const well = leadDock(this.engine.config.ecg.layout.tray, index);
      const socket = this.add.image(0, -4, `ecg-socket-${target.id}`).setDisplaySize(30, 18).setAlpha(.5);
      const socketId = this.add.text(0, 10, target.label, {
        fontFamily: getComputedStyle(document.body).fontFamily, fontSize: '13px', fontStyle: 'bold', color: '#164676', resolution: 2,
      }).setOrigin(.5);
      const port = this.add.container(well.x, well.y, [socket, socketId]).setVisible(false);
      this.leadPorts.set(target.id, port);
      this.leadLayer?.addAt(port, 0);
      const disc = this.add.image(0, 0, target.art ? `ecg-electrode-${target.id}` : 'ecg-leads').setDisplaySize(24, 27);
      const label = this.add.text(0, 15, target.label, {fontFamily:getComputedStyle(document.body).fontFamily,fontSize:'13px',fontStyle:'bold',color:'#164676',stroke:'#ffffff',strokeThickness:3.5,resolution:2}).setName('lead-label').setOrigin(.5);
      const lead = this.add.container(placed ? target.x : well.x, placed ? target.y : well.y, [disc, label]);
      lead.setName(target.id).setSize(26, 28);
      if (!this.engine.ecg.validated.has(target.id)) {
        lead.setInteractive({ useHandCursor: true }); this.input.setDraggable(lead);
        lead.on('pointerdown', (pointer: Phaser.Input.Pointer) => { if (this.pressedOnCanvas(pointer) && !this.engine.paused && this.engine.ecg.preparationReady) { this.engine.ecg.selected = target.id; this.engine.refresh(); } });
      }
      this.leads.set(target.id, lead); this.leadLayer?.add(lead);
    });
    this.syncLeadPositions();
  }

  /** In its well a lead stands upright. On its cable it is the round drawing, whose plug `turnPlug` keeps on the cable. */
  private dressLead(lead: Phaser.GameObjects.Container, wired: boolean) {
    const disc = lead.getAt(0) as Phaser.GameObjects.Image, art = `ecg-${wired ? 'placed' : 'electrode'}-${lead.name}`;
    if (this.textures.exists(art)) disc.setTexture(art);
    const size = placedArtSize * this.engine.config.ecg.layout.image.width;
    if (wired) disc.setY(0).setDisplaySize(size, size);
    else disc.setY(-7).setRotation(0).setDisplaySize(30, 34);
  }

  private readonly turnPlug = (id: string, angle: number) => {
    const lead = this.leads.get(id);
    // The lead itself may lean in the hand; its plug stays on the cable.
    if (lead) (lead.getAt(0) as Phaser.GameObjects.Image).setRotation(angle - lead.rotation);
  };

  private syncLeadPositions(animate=false, refused=false) {
    let sentBack = 0;
    this.leadTally?.setText(`${this.engine.ecg.placed.size}/${this.engine.ecg.targets.length}`);
    const tray=this.engine.config.ecg.layout.tray;
    this.engine.ecg.targets.forEach((lead,index)=>{
      const object=this.leads.get(lead.id);if(!object)return;
      const target=this.engine.ecg.targets.find(t=>t.id===this.engine.ecg.placements[lead.id]);
      const port = this.leadPorts.get(lead.id);
      // Larger pickup area in the well only. On the chest, adjacent electrodes
      // must not capture each other's hits, especially in a compact tablet frame.
      const hit = object.input?.hitArea as Phaser.Geom.Rectangle | undefined;
      if (hit) {
        const extent = target ? Math.min(22, target.snapRadius * 2) : 46;
        hit.setTo((object.width - extent) / 2, (object.height - extent) / 2, extent, extent);
      }
      const label = object.getByName('lead-label') as Phaser.GameObjects.Text;
      if (!target) {
        // A clip waiting in its well has room to be drawn larger than one on the ribs.
        label.setPosition(0, 13);
        this.dressLead(object, false);
      } else {
        this.dressLead(object, true);
        const [lx, ly] = boardTagOffsets[target.id] ?? [0, -21];
        label.setPosition(lx, ly);
      }
      if (port && port.visible !== !!target) {
        this.tweens.killTweensOf(port);
        port.setVisible(!!target).setScale(1);
        if (target && animate && !this.reduceMotion) {
          port.setScale(.72);
          this.tweens.add({targets: port, scale: 1, duration: 200, ease: 'Back.Out'});
        }
      }
      this.tweens.killTweensOf(object);
      object.setAngle(0);
      const well=leadDock(tray,index);
      const x=target?.x??well.x,y=target?.y??well.y;
      if (animate && !this.reduceMotion && (object.x !== x || object.y !== y)) {
        // A lead sent back to its well travels slowly enough to be followed.
        // A wrong one shakes its head first, like every other refused piece.
        const wait = refused && !target ? 220 + 80 * sentBack++ : 0;
        if (wait) this.tweens.add({targets:object, angle:{from:-16, to:16}, delay:wait - 220, duration:55, yoyo:true, repeat:1, onComplete:() => object.setAngle(0)});
        this.tweens.add({targets:object, x, y, delay:wait, duration:target ? 180 : 400, ease:target ? 'Cubic.Out' : 'Back.Out', easeParams:[1.2]});
      } else object.setPosition(x,y);
      if(this.engine.ecg.validated.has(lead.id) || !this.engine.ecg.preparationReady)object.disableInteractive();
      else object.setInteractive({ useHandCursor: true });
    });
  }

  private clearECGBoard() {
    this.ecgBoard?.destroy(true);
    this.leadLayer?.destroy(true);
    this.leadShadow?.destroy();
    this.leadShadow = undefined;
    this.leadDrop = this.leadCatch = this.cancelledLead = undefined;
    this.leadGuides?.destroy();
    this.leadGuides = undefined;
    this.leadWires?.destroy();
    this.leadWires = undefined;
    this.heldLead = undefined;
    this.ecgBoard = undefined;
    this.leadTally = undefined;
    this.leadLayer = undefined;
    this.leads.clear();
    this.leadPorts.clear();
  }

  /** Keep Phaser's camera and ECG hit targets in step with React mission UI. */
  /** The patient sighs with relief and smiles. */
  comfort() {
    if (this.reduceMotion) return;
    this.relievedAt = this.motion.time;
    this.patientFx?.relief();
  }
  private syncMissionView() {
    const kind = this.engine.mission.current.kind;
    const missionId = this.engine.mission.current.id;
    if (this.lastKind !== kind) {
      this.hotspotLabels.forEach(name => name.setVisible(false));
      this.clearECGBoard();
      if (kind === 'placement' && !isPhone()) this.ensureECGBoard();
      this.lastKind = kind;
    }
    if (this.lastMissionId !== missionId) {
      this.applyCameraFrame();
      this.lastMissionId = missionId;
      this.queueResize();
    }
    if (kind === 'placement' && !isPhone() && !this.ecgBoard) this.ensureECGBoard();
    if (kind === 'placement' && isPhone() && this.ecgBoard) this.clearECGBoard();
  }

  update(_clock: number, delta: number) {
    this.engine.update(delta);
    if (this.motionPaused !== this.engine.paused) {
      this.motionPaused = this.engine.paused;
      if (this.motionPaused) this.tweens.pauseAll();
      else this.tweens.resumeAll();
    }
    if (this.motionPaused) return;
    const current = this.engine.mission.current;
    const talking = current.id === 'PATIENT_INFORMATION' && this.engine.mission.completed.has('history');
    const breathingState = this.engine.patient.state.breathing;
    const severity = breathingState === 'severe' ? 2.4 : breathingState === 'labored' ? 1.4 : .5;
    if (!this.reduceMotion) this.motion.advance(delta, this.engine.vitals.current.rr, severity, talking);
    const time = this.motion.time;
    // Release the camera instantly if a tool is picked up during the pull-back.
    const zoom = this.reduceMotion || (!talking && this.engine.tools.selected) ? 0 : this.motion.zoom;
    if (zoom !== this.talkZoom || (current.id === 'EMERGENCY_TRANSITION' && !this.reduceMotion)) {
      this.talkZoom = zoom;
      this.applyCameraFrame();
    }
    this.gameAudio.update(delta, this.engine.vitals.current.hr, this.engine.emergency.alarm);
    const kind = this.engine.mission.current.kind;
    const occupied = talking || this.engine.tools.selected !== null || !!this.engine.interaction.pending;
    const quiet = occupied || this.engine.emergency.alarm || kind === 'placement' || kind === 'decision';
    this.ambient.advance(delta, quiet, this.reduceMotion);
    const { seconds: t, intensity } = this.ambient;
    const px = this.scale.width ? Phaser.Math.Clamp(this.input.activePointer.x / this.scale.width * 2 - 1, -1, 1) : 0;
    this.daylight?.(t, px * intensity, this.engine.emergency.alarm);
    for (const mote of this.dustMotes) {
      mote.shape.setVisible(intensity > 0);
      if (!intensity) continue;
      mote.shape.x = mote.baseX + Math.sin(t * mote.speed + mote.phase) * 14;
      mote.shape.y = mote.baseY + Math.cos(t * mote.speed * .8 + mote.phase) * 10;
      mote.shape.setAlpha(intensity * (.18 + .14 * Math.sin(t * 1.2 + mote.phase)));
    }
    const frameSize = `${this.game.canvas.width}x${this.game.canvas.height}`;
    if (this.cameraFrameSize !== frameSize) this.applyCameraFrame(this.game.canvas.width, this.game.canvas.height);
    this.syncMissionView();
    const patient = this.engine.patient.state;
    if (!this.patientRigActive && patient.animation !== this.patientAnimation) {
      this.patientAnimation = patient.animation;
      const inDistress = patient.animation === 'critical';
      const normalPatient = this.patient;
      const criticalPatient = this.criticalPatient;
      if (normalPatient && criticalPatient) {
        this.tweens.killTweensOf(normalPatient); this.tweens.killTweensOf(criticalPatient);
        if (this.reduceMotion) { normalPatient.setAlpha(inDistress ? 0 : 1); criticalPatient.setAlpha(inDistress ? 1 : 0); }
        else {
          this.tweens.add({ targets: normalPatient, alpha: inDistress ? 0 : 1, duration: 420, ease: 'Sine.InOut' });
          this.tweens.add({ targets: criticalPatient, alpha: inDistress ? 1 : 0, duration: 420, ease: 'Sine.InOut' });
        }
      }
    } else if (this.patientRigActive) {
      this.patientAnimation = patient.animation;
    }

    const skinTint = patient.condition === 'critical' ? 0xf2d4ce : patient.condition === 'unstable' ? 0xf7fafe : 0xffffff;
    const conditionTint = patient.condition === 'critical' ? 0xe4b5a8 : patient.condition === 'unstable' ? 0xdfe8f2 : 0xffffff;
    const { nod, mouth } = this.replyMotion.sample(time);
    const attention = this.reduceMotion ? 0 : this.motion.zoom;
    const breathing = this.reduceMotion ? 0 : this.motion.breath;
    const neck = this.reduceMotion ? 0 : this.motion.neckLift;
    const responseAge = (time - this.patientResponseAt) / 480;
    const responsePulse = this.reduceMotion || responseAge >= 1 ? 0 : Math.sin(Math.PI * responseAge) ** 2;
    if (this.patientRigActive) {
      for (const part of this.patientTintableParts) part.setTint(skinTint);
      const laboured = patient.breathing !== 'normal' && patient.animation !== 'recovering';
      if (laboured && !this.reduceMotion && !talking && time >= this.nextGaspAt) {
        this.gaspAt = time;
        this.nextGaspAt = time + (patient.breathing === 'severe' ? 3600 : 7400) + Math.random() * 2600;
      }
      const gasp = this.reduceMotion ? 0 : gaspPose(time - this.gaspAt);
      const relief = this.reduceMotion ? 0 : reliefPose(time - this.relievedAt);
      const { shake, wince } = this.reduceMotion ? { shake: 0, wince: 0 } : refusalPose(time - this.refusedAt);
      const critical = patient.condition === 'critical' && patient.animation !== 'recovering';
      this.patientFx?.update(time, delta, {
        sweat: this.reduceMotion || patient.animation === 'recovering' || patient.condition === 'stable' ? 0 : critical ? 1 : .34,
        panting: this.reduceMotion || !laboured || talking ? 0 : critical ? 1 : .45,
      }, this.motion.phase >= .4);
      const liftY = breathing * 2.7 + gasp * 2.6 + relief * 1.6;
      const scaleDelta = breathing * .0095 + gasp * .012 + relief * .008;
      if (this.patientChestGroup) {
        this.patientChestGroup.setPosition(
          this.patientChestBase.x,
          this.patientChestBase.y - liftY,
        );
        this.patientChestGroup.setScale(
          1 + scaleDelta * 0.55,
          1 + scaleDelta,
        );
      }
      if (this.patientHeadGroup) {
        const tremor = patient.animation === 'critical' && !this.reduceMotion ? Math.sin(time / 160) * .35 : 0;
        this.patientHeadGroup.setPosition(
          this.patientHeadBase.x + tremor + shake * 2.6,
          this.patientHeadBase.y - neck * 1.15 - gasp * 2.2 + responsePulse * 1.4 + nod * 2.5 + relief * 1.8,
        );
        this.patientHeadGroup.setRotation(neck * .011 - gasp * .03 + responsePulse * .018 + nod * .029 + shake * .035 + relief * .045);
      }
      const browLift = patient.condition === 'critical' ? -2.2 : patient.breathing !== 'normal' ? -0.9 : 0;
      const inCrisisExpression = patient.condition === 'critical' && patient.animation !== 'recovering';
      // Breathless but not yet in crisis: worried, and never the resting smile.
      const uneasy = !inCrisisExpression && patient.condition !== 'stable' && patient.animation !== 'recovering';
      this.patientBrowLayers.forEach((brow, idx) => {
        brow.img.setY(brow.baseY + browLift - Math.abs(nod) * 1.8 - responsePulse * 1.1 - gasp * 2 + wince * 1.8);
        brow.img.setRotation(inCrisisExpression ? (idx === 0 ? -0.075 : 0.085) : uneasy ? (idx === 0 ? -0.045 : 0.05) : 0);
      });
      if (this.patientMouthLayer) {
        this.patientMouthLayer.img.setFlipY(inCrisisExpression || uneasy);
        this.patientMouthLayer.img.setScale(
          this.patientMouthLayer.baseScaleX * (1 - Math.max(0, mouth) * .085),
          this.patientMouthLayer.baseScaleY * (inCrisisExpression ? .68 : (uneasy ? .72 : 1) + mouth + Math.max(0, breathing) * .035 + gasp * .55 + relief * .25),
        );
        this.patientMouthLayer.img.setY(this.patientMouthLayer.baseY + (inCrisisExpression ? 1.8 : (uneasy ? 1.6 : 0) + mouth * 1.2));
      }
      if (!this.reduceMotion && time >= this.nextBlinkAt) {
        this.blinkStart = time;
        this.nextBlinkAt = time + (inCrisisExpression ? 1850 : 3200) + Math.random() * 1900;
      }
      const blink = this.reduceMotion ? 0 : Math.max(blinkAt(time - this.blinkStart), wince * .8, relief * .95);
      const looking = Phaser.Math.Clamp(attention + (this.reduceMotion || attention ? 0 : idleGlance(time) * 1.5), -1.5, 1.5);
      this.drawBendingPatient({
        time, breath: breathing, follow: neck, gasp, relief, nod, shake, wince, response: responsePulse, glance: looking,
        tremor: patient.animation === 'critical' && !this.reduceMotion ? Math.sin(time / 160) * .5 : 0,
        blink: this.reduceMotion ? 0 : blinkAt(time - this.blinkStart), talk: Math.max(0, mouth),
        distress: inCrisisExpression ? 2 : uneasy ? 1 : 0,
        // Half strength: the neck now shares the colour, so the face no longer needs to carry it alone.
        skin: [16, 8, 0].map(shift => .5 + (skinTint >> shift & 255) / 510) as [number, number, number],
      });
      for (const eye of this.patientEyeLayers) {
        eye.img.setX(eye.x + eye.glance * looking * (1 - blink))
          .setScale(eye.img.scaleX, eye.baseScaleY * (1 - blink)).setAlpha(1 - blink ** 3);
      }
      for (const lash of this.patientEyelashLayers) lash.img.setScale(lash.img.scaleX, lash.baseScaleY * (1 - blink * .78));
    } else {
      this.patient?.setTint(conditionTint);
      this.patient?.setScale(this.patientBaseScale.x * (1 + breathing * .002 * severity), this.patientBaseScale.y * (1 + breathing * .006 * severity + responsePulse * .003));
      this.criticalPatient?.setScale(this.patientBaseScale.x * (1 + breathing * .002 * severity), this.patientBaseScale.y * (1 + breathing * .006 * severity + responsePulse * .003));
      this.patient?.setX(this.engine.config.presentation!.patient.x + (patient.animation === 'critical' && !this.engine.paused && !this.reduceMotion ? Math.sin(time / 110) * 1.2 : 0));
      this.criticalPatient?.setX(this.engine.config.presentation!.patient.x + (patient.animation === 'critical' && !this.engine.paused && !this.reduceMotion ? Math.sin(time / 110) * 1.2 : 0));
    }
    const graphics = this.graphics; if (!graphics) return; graphics.clear();
    if (!this.reduceMotion && !occupied && (kind === 'interaction' || kind === 'intro' || kind === 'transition')
      && (patient.breathing === 'labored' || patient.breathing === 'severe') && patient.animation !== 'recovering') {
      const chest = this.engine.hotspots.definitions.find(spot => spot.id === 'chest');
      if (chest) {
        const waveCycle = (breathing / 2 + 1) * .5;
        const waveColor = patient.breathing === 'severe' ? 0xe88f75 : 0x7bc2e8;
        const cx = chest.x;
        const cy = chest.y - breathing * 2.7;
        for (let ringIdx = 0; ringIdx < 2; ringIdx += 1) {
          const drift = ringIdx * 10 + waveCycle * 8;
          const alpha = (0.42 - ringIdx * 0.14) * (0.55 + waveCycle * 0.45);
          graphics.lineStyle(2.2, waveColor, alpha);
          graphics.beginPath();
          graphics.arc(cx - 56 - drift, cy - 8, 12 + ringIdx * 6, Math.PI * 0.72, Math.PI * 1.28, false);
          graphics.strokePath();
          graphics.beginPath();
          graphics.arc(cx + 52 + drift, cy - 8, 12 + ringIdx * 6, -Math.PI * 0.28, Math.PI * 0.28, false);
          graphics.strokePath();
        }
      }
    }
    // Emergency stage vignette is rendered full-bleed by .crisis-vignette in CSS so no world-space rectangle cuts mid-viewport.
    this.label?.setVisible(false);
    const pointer = this.input.activePointer;
    const pending = this.engine.interaction.pending;
    const actionToolId = pending ? this.activeInteraction?.toolId : this.engine.tools.selected;
    const activeTool = actionToolId ? this.engine.tools.get(actionToolId) : undefined;
    const illustration = activeTool && `tool-illustrated-${activeTool.id}`;
    const texture = illustration && this.textures.exists(illustration) ? illustration : pending && activeTool?.visual?.contactSprite ? `tool-contact-${activeTool.id}` : activeTool && this.textures.exists(`tool-${activeTool.id}`) ? `tool-${activeTool.id}` : '';
    const dragPoint = this.toolDragPoint === undefined ? this.gamePointToWorld(pointer.x, pointer.y) : this.toolDragPoint;
    const pendingTarget = pending && this.activeInteraction?.targetId ? this.engine.hotspots.definitions.find(item => item.id === this.activeInteraction?.targetId) : undefined;
    const toolPoint = pendingTarget ? { x: pendingTarget.x, y: pendingTarget.y } : dragPoint;
    const showTool = kind === 'interaction' && Boolean(toolPoint) && Boolean(pending);
    const canShowSprite = showTool && Boolean(texture) && this.textures.exists(texture);
    this.toolShadow?.setVisible(false);
    if (canShowSprite && toolPoint && activeTool && pending) {
      const pose = instrumentPose(activeTool, illustration === texture, toolPoint,
        pending.total - pending.remaining, pending.total, this.reduceMotion);
      this.toolGhost?.setTexture(texture).setOrigin(pose.anchor.x, pose.anchor.y)
        .setDisplaySize(pose.width, pose.height).setPosition(pose.x, pose.y)
        .setAlpha(1).setAngle(pose.angle).setVisible(true);
      if (activeTool.id !== 'interview') {
        this.toolShadow?.setDisplaySize(pose.width * .83, pose.height * .55)
          .setPosition(pose.x + (.5 - pose.anchor.x) * pose.width, pose.y + pose.height * .24)
          .setAlpha(.32 * (1 - pose.settle)).setVisible(true);
      }
      this.toolGhostLabel?.setVisible(false);
    } else {
      this.toolGhost?.setVisible(false);
      if (showTool && activeTool && toolPoint) this.toolGhostLabel?.setText(activeTool.name).setPosition(toolPoint.x + 25, toolPoint.y - 18).setVisible(true);
      else this.toolGhostLabel?.setVisible(false);
    }
    if (kind === 'interaction') {
      // The DOM layer owns neutral + markers and keyboard focus. Do not
      // advertise tool correctness with canvas rings before an action occurs.
      for (const hotspot of this.engine.hotspots.definitions) {
        const name = this.hotspotLabels.get(hotspot.id);
        if (name && this.debug) {
          name.setText(hotspot.label);
          paintHint(graphics, name, this.cameraWorldView, this.cameras.main.zoom, hotspot, this.engine.hotspots.definitions);
        } else name?.setVisible(false);
      }
      const currentPending = this.engine.interaction.pending;
      if (currentPending) {
        const target = this.engine.hotspots.definitions.find(item => item.id === currentPending.objective.target);
        if (target) {
          const progress = currentPending.total > 0 ? Phaser.Math.Clamp(1 - currentPending.remaining / currentPending.total, 0, 1) : 1;
          if (!this.reduceMotion && currentPending.objective.tool !== 'interview') {
            const wavePhase = (time % 900) / 900;
            graphics.lineStyle(2.5, 0x74cdfb, (1 - wavePhase) * 0.72).strokeCircle(target.x, target.y, target.radius + 7 + wavePhase * 20);
          }
          paintDwell(graphics, target, this.cameras.main.zoom, progress);
        }
      }
    }
    if (this.leadGuides) {
      paintLeadGuides(this.leadGuides, this.engine.ecg, this.engine.config.ecg.layout.tray,
        this.leadDrop ?? this.gamePointToWorld(pointer.x, pointer.y), this.engine.hints.visible || this.debug);
      this.leads.forEach((lead, id) => lead.setScale(this.engine.ecg.selected === id ? 1.08 : 1));
      this.swingLead(delta);
    }
    this.leadWires?.draw(this.leads, this.heldLead, this.turnPlug);
    this.game.canvas.style.cursor = this.engine.tools.dragging ? 'grabbing' : 'default';
  }
}
