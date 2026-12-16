import { electrodeArt, leadSocketArt } from '../electrodeArt';
import { toolIllustrationTexture } from '../toolIllustrationTexture';
import {reducedMotion} from '../../course/preferences';
import { BedsideMotion, blinkAt } from '../bedsideMotion';
import Phaser from 'phaser';
import { ASSETS } from '../../constants/assets';
import { clientToWorld, worldToClient, ROOM_UI_OCCLUDERS } from '../presentationCoordinates';
import { suppliedPatientFrame, suppliedPatientPoint } from '../suppliedPatientPresentation';
import type { AudioSystem } from '../systems/AudioSystem';
import type { CaseEngine } from '../core/CaseEngine';
import type { InteractionEventData, PatientState, Point } from '../types';
import { ecgPreparationArt } from '../suppliedECGLayout';
import { MALE_FACIAL_BOX, MALE_HAIR_BOX, registerMalePatientTextures } from '../patientMaleOverlays';

export class PatientRoomScene extends Phaser.Scene {
  private patient?: Phaser.GameObjects.Image;
  private criticalPatient?: Phaser.GameObjects.Image;
  private patientRigActive = false;
  private patientChestGroup?: Phaser.GameObjects.Container;
  private patientChestBase = { x: 0, y: 0 };
  private patientHeadGroup?: Phaser.GameObjects.Container;
  private patientHeadBase = { x: 0, y: 0 };
  private patientBlanketLayer?: Phaser.GameObjects.Image;
  private patientEyeLayers: Array<{img: Phaser.GameObjects.Image; baseScaleY: number}> = [];
  private patientEyelashLayers: Array<{ img: Phaser.GameObjects.Image; baseScaleY: number }> = [];
  private patientBrowLayers: Array<{ img: Phaser.GameObjects.Image; baseY: number }> = [];
  private patientMouthLayer?: { img: Phaser.GameObjects.Image; baseScaleY: number; baseY: number };
  private patientTintableParts: Phaser.GameObjects.Image[] = [];
  private motion = new BedsideMotion();
  private nextBlinkAt = 2400;
  private blinkStart = -1000;
  private motionPaused = false;
  private talkZoom = 0;
  private replyAt = -5000;
  private toolGhost?: Phaser.GameObjects.Image;
  private toolShadow?: Phaser.GameObjects.Ellipse;
  private toolGhostLabel?: Phaser.GameObjects.Text;
  private toolDragPoint: Point | null | undefined;
  private patientBaseScale = { x: 1, y: 1 };
  private patientAnimation: PatientState['animation'] = 'dyspnea';
  private patientResponseAt = Number.NEGATIVE_INFINITY;
  private graphics?: Phaser.GameObjects.Graphics;
  private label?: Phaser.GameObjects.Text;
  private hotspotLabels = new Map<string, Phaser.GameObjects.Text>();
  private lastDraggedTool: string|null=null;
  private lastKind = '';
  private lastMissionId = '';
  private cameraFrameSize = '';
  private cameraWorldView = { x: 0, y: 0, width: 1000, height: 720 };
  private cameraViewport = { width: 1000, height: 720 };
  private resizeObserver?: ResizeObserver;
  private resizeFrame = 0;
  private ecgBoard?: Phaser.GameObjects.Container;
  private leadLayer?: Phaser.GameObjects.Container;
  private leads = new Map<string, Phaser.GameObjects.Container>();
  private leadPorts = new Map<string, Phaser.GameObjects.Container>();
  private leadWires?: Phaser.GameObjects.Graphics;
  private activeInteraction: InteractionEventData | null = null;
  private unsubscribeBus?: () => void;
  private reduceMotion = false;
  private skyOverlay?: Phaser.GameObjects.Image;
  private curtainLeft?: Phaser.GameObjects.Image;
  private curtainRight?: Phaser.GameObjects.Image;
  private sunRays: Phaser.GameObjects.Polygon[] = [];
  private dustMotes: Array<{ shape: Phaser.GameObjects.Arc; baseX: number; baseY: number; speed: number; phase: number }> = [];

  constructor(readonly engine: CaseEngine, readonly gameAudio: AudioSystem, readonly debug: boolean) { super('PatientRoomScene'); }

  preload() {
    // Reuse the page's image preloads instead of requesting each asset as an XHR blob.
    this.load.imageLoadType = 'HTMLImageElement';
    const assets = this.engine.config.assets;
    this.load.image('room', assets.room);
    this.load.image('clinic-sky', ASSETS.clinicMotion.bgSkyClouds);
    this.load.image('clinic-curtain-l', ASSETS.clinicMotion.bgCurtainLeft);
    this.load.image('clinic-curtain-r', ASSETS.clinicMotion.bgCurtainRight);
    this.load.image('patient', assets.patient);
    this.load.image('patient-critical', assets.patientCritical);
    if (assets.patientSupport) {
      this.load.image('patient-bed', assets.patientSupport.bed);
      this.load.image('patient-pillow', assets.patientSupport.pillow);
      const pb = ASSETS.patientBed;
      this.load.image('pb-neck', pb.neck);
      this.load.image('pb-topwear', pb.topwear);
      this.load.image('pb-blanket', pb.blanket);
      this.load.image('pb-handwear', pb.handwear);
      this.load.image('pb-back-hair', pb.backHair);
      this.load.image('pb-ears', pb.ears);
      this.load.image('pb-face', pb.face);
      this.load.image('pb-eyewhite-r', pb.eyewhiteR);
      this.load.image('pb-eyewhite-l', pb.eyewhiteL);
      this.load.image('pb-irides-r', pb.iridesR);
      this.load.image('pb-irides-l', pb.iridesL);
      this.load.image('pb-eyelash-r', pb.eyelashR);
      this.load.image('pb-eyelash-l', pb.eyelashL);
      this.load.image('pb-nose', pb.nose);
      this.load.image('pb-mouth', pb.mouth);
      this.load.image('pb-eyebrow-r', pb.eyebrowR);
      this.load.image('pb-eyebrow-l', pb.eyebrowL);
      this.load.image('pb-front-hair', pb.frontHair);
      this.load.image('pb-headwear', pb.headwear);
    }
    this.load.image('ecg-leads', assets.ecgLeads);
    this.load.image('ecg-chest', assets.ecgChest);
    for (const target of this.engine.config.ecg.targets) {
      if (target.art) this.load.image(`ecg-electrode-${target.id}`, electrodeArt(target.art.color));
      this.load.image(`ecg-socket-${target.id}`, leadSocketArt(target.art?.color));
    }
    for (const item of ecgPreparationArt) this.load.image(`ecg-prep-${item.id}`, item.sprite);
    for (const tool of this.engine.config.tools) {
      const illustration = toolIllustrationTexture(tool.id);
      if (illustration) this.load.image(`tool-illustrated-${tool.id}`, illustration);
      if (tool.sprite) this.load.image(`tool-${tool.id}`, tool.sprite);
      if (tool.visual?.contactSprite) this.load.image(`tool-contact-${tool.id}`, tool.visual.contactSprite);
    }
  }

  create() {
    this.createToolTextures();
    const assets = this.engine.config.assets;
    // Extend the room beyond the logical play area so camera framing never
    // exposes empty canvas edges on wide or portrait displays.
    const layout = this.engine.config.presentation!;
    this.add.image(layout.background.x, layout.background.y, 'room').setDisplaySize(layout.background.width, layout.background.height);
    if (this.textures.exists('clinic-sky')) {
      this.skyOverlay = this.add.image(layout.background.x + 140, 120, 'clinic-sky')
        .setDisplaySize(1600, 175)
        .setAlpha(0.16)
        .setDepth(1);
    }
    if (this.textures.exists('clinic-curtain-l')) {
      this.curtainLeft = this.add.image(layout.background.x + 88, 0, 'clinic-curtain-l')
        .setOrigin(0.5, 0)
        .setDisplaySize(62, 210)
        .setAlpha(0.46)
        .setDepth(2);
    }
    if (this.textures.exists('clinic-curtain-r')) {
      this.curtainRight = this.add.image(layout.background.x + 425, 0, 'clinic-curtain-r')
        .setOrigin(0.5, 0)
        .setDisplaySize(76, 232)
        .setAlpha(0.46)
        .setDepth(2);
    }
    const ray1 = this.add.polygon(layout.background.x + 95, 115, [0, 0, 118, 0, 212, 238, 92, 238], 0xfffbeb, 0.08).setDepth(2);
    const ray2 = this.add.polygon(layout.background.x + 250, 115, [0, 0, 92, 0, 182, 238, 86, 238], 0xfff8dc, 0.06).setDepth(2);
    this.sunRays = [ray1, ray2];
    for (let i = 0; i < 8; i += 1) {
      const bx = 360 + i * 74;
      const by = 140 + (i % 4) * 58;
      const mote = this.add.circle(bx, by, 2.2 + (i % 3) * 0.8, 0xfff8dc, 0.28).setDepth(3);
      this.dustMotes.push({ shape: mote, baseX: bx, baseY: by, speed: 0.45 + (i % 3) * 0.2, phase: i * 1.1 });
    }
    // Extended lower hospital floor wash + bed base/caster completion so raw PSD bottom crop never leaves the bed cut off
    this.add.rectangle(layout.background.x, layout.background.y + layout.background.height / 2 + 120, layout.background.width + 400, 260, 0xeef6fa).setDepth(0);
    const body = layout.patient;
    // Support layers share the patient's registration and stay above background window effects.
    if (assets.patientSupport) {
      this.drawBedFloorCompletion();
      this.add.image(body.x, body.y, 'patient-bed').setDisplaySize(body.width, body.height).setDepth(5);
      this.add.image(body.x, body.y, 'patient-pillow').setDisplaySize(body.width, body.height).setDepth(5);
    }
    this.patient = this.add.image(body.x, body.y, 'patient').setDisplaySize(body.width, body.height).setDepth(5);
    this.patientBaseScale = { x: this.patient.scaleX, y: this.patient.scaleY };
    this.criticalPatient = this.add.image(body.x, body.y, 'patient-critical').setDisplaySize(body.width, body.height).setAlpha(0).setDepth(5);
    if (assets.patient === assets.patientCritical) this.criticalPatient.setTint(0xe4b5a8);
    if (assets.patientSupport && this.textures.exists('pb-face') && this.textures.exists('pb-topwear')) {
      registerMalePatientTextures(this);
      this.buildSeparatedPatientRig();
    }
    this.graphics = this.add.graphics().setDepth(10);
    this.toolGhost = this.add.image(0, 0, 'ecg-leads').setDisplaySize(54, 54).setAlpha(.85).setDepth(30).setVisible(false);
    this.toolShadow = this.add.ellipse(0, 0, 38, 13, 0x0b2925, .24).setDepth(29).setVisible(false);
    this.toolGhostLabel = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#edfff2', backgroundColor: '#244b42', padding: { x: 10, y: 7 }, resolution: 2 }).setOrigin(.5).setDepth(30).setVisible(false);
    this.label = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '13px', color: '#254c42', backgroundColor: '#f1f8ec', padding: { x: 10, y: 6 }, resolution: 2 }).setDepth(20);
    for (const hotspot of this.engine.hotspots.definitions) {
      const name = this.add.text(hotspot.x + hotspot.radius + 10, hotspot.y, hotspot.label, {
        fontFamily: 'sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#effaf2',
        backgroundColor: '#214f78f0', padding: { x: 9, y: 7 }, stroke: '#9fdaff66', strokeThickness: 1, resolution: 2,
      }).setOrigin(0, .5).setDepth(14).setVisible(false);
      this.hotspotLabels.set(hotspot.id, name);
    }
    this.unsubscribeBus = this.engine.bus.subscribe(event => {
      this.showInteractionFeedback(event.interaction);
      if (event.type === 'QUESTION_ASKED' || (event.type === 'WRONG_ACTION' && event.detail.startsWith('ask-'))) {
        this.replyAt = this.motion.time;
      }
      if(event.type==='TOOL_DRAG_STARTED')this.lastDraggedTool=event.detail;
      if(event.type==='TOOL_DRAG_ENDED'&&event.detail==='cancelled'&&this.lastDraggedTool&&this.toolGhost?.visible)this.returnTool(this.lastDraggedTool,{x:this.toolGhost.x,y:this.toolGhost.y});
      if (event.interaction && event.interaction.phase !== 'started' && event.interaction.toolId && event.interaction.point) this.returnTool(event.interaction.toolId,event.interaction.point);
      if (event.type === 'TOOL_DRAG_CANCELLED' && this.toolGhost?.visible) this.returnTool(event.detail,{x:this.toolGhost.x,y:this.toolGhost.y});
      if (event.type === 'MISSION_CHANGED') this.syncMissionView();
      if (['ECG_CONFIRMED','ECG_LEAD_REMOVED','ECG_LEAD_PLACED'].includes(event.type) || event.type==='WRONG_ACTION' && this.engine.mission.current.kind==='placement') this.syncLeadPositions(event.type !== 'ECG_CONFIRMED');
    });
    const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.reduceMotion = reducedMotion();
    const onMotionPreferenceChange = () => { this.reduceMotion = reducedMotion(); this.applyCameraFrame(); };
    motionPreference?.addEventListener?.('change', onMotionPreferenceChange);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeBus?.(); this.unsubscribeBus = undefined;
      motionPreference?.removeEventListener?.('change', onMotionPreferenceChange);
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.engine.mission.current.kind === 'interaction') this.engine.useAt(this.gamePointToWorld(pointer.x, pointer.y));
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.engine.mission.current.kind === 'placement' && pointer.getDistance() < 12 && over.length === 0 && this.engine.ecg.selected) this.place(this.engine.ecg.selected, this.gamePointToWorld(pointer.x, pointer.y));
    });
    this.input.on('drag', (_pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.Container, x: number, y: number) => {
      if (!this.engine.paused) {
        object.setPosition(x, y);
        this.leadLayer?.bringToTop(object);
      }
    });
    this.input.on('dragend', (pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.Container) => {
      this.place(object.name, this.gamePointToWorld(pointer.x, pointer.y));
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, (gameSize: Phaser.Structs.Size) => this.applyCameraFrame(gameSize.width, gameSize.height));
    const host = this.game.canvas.parentElement;
    if (host && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.queueResize());
      this.resizeObserver.observe(host);
    }
    window.addEventListener('resize', this.queueResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.resizeObserver?.disconnect();
      this.resizeObserver = undefined;
      window.removeEventListener('resize', this.queueResize);
      if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
    });
    this.queueResize();
    // The camera guard requires RUNNING, which Phaser sets only after create() returns.
    this.events.once(Phaser.Scenes.Events.CREATE, () => this.applyCameraFrame());
    // Only the first fully drawn room may expose the HUD, monitor and start controls.
    this.events.once(Phaser.Scenes.Events.RENDER, () => {
      this.game.canvas.closest('#root')?.removeAttribute('inert');
    });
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
    const isMalePatient = this.engine.config.id.includes('case-02');
    if (!isMalePatient) {
      makeHeadPart('pb-back-hair', -69, -99, 150, 154, false);
    }
    makeHeadPart('pb-ears', -50, -20, 31, 45, true);
    makeHeadPart('pb-face', -68, -104, 141, 159, true);
    const whiteR = makeHeadPart('pb-eyewhite-r', -4, -22, 28, 13);
    const whiteL = makeHeadPart('pb-eyewhite-l', 42, -29, 21, 14);
    const irisR = makeHeadPart('pb-irides-r', -2, -21, 26, 13);
    const irisL = makeHeadPart('pb-irides-l', 41, -29, 22, 16);
    this.patientEyeLayers.push(...[whiteR,whiteL,irisR,irisL].map(img => ({img,baseScaleY:img.scaleY})));
    const lashR = makeHeadPart('pb-eyelash-r', -14, -31, 41, 24);
    const lashL = makeHeadPart('pb-eyelash-l', 44, -33, 22, 12);
    this.patientEyelashLayers.push({ img: lashR, baseScaleY: lashR.scaleY }, { img: lashL, baseScaleY: lashL.scaleY });
    makeHeadPart('pb-nose', 36, -33, 19, 42, true);
    const mouthImg = makeHeadPart('pb-mouth', 12, 11, 47, 19);
    this.patientMouthLayer = { img: mouthImg, baseScaleY: mouthImg.scaleY, baseY: mouthImg.y };
    if (isMalePatient) {
      makeHeadPart('pb-male-facial', MALE_FACIAL_BOX.dx, MALE_FACIAL_BOX.dy, MALE_FACIAL_BOX.width, MALE_FACIAL_BOX.height);
      makeHeadPart('pb-male-hair', MALE_HAIR_BOX.dx, MALE_HAIR_BOX.dy, MALE_HAIR_BOX.width, MALE_HAIR_BOX.height);
    } else {
      const browR = makeHeadPart('pb-eyebrow-r', -11, -42, 38, 17);
      const browL = makeHeadPart('pb-eyebrow-l', 41, -47, 25, 15);
      this.patientBrowLayers.push({ img: browR, baseY: browR.y }, { img: browL, baseY: browL.y });
      makeHeadPart('pb-front-hair', -50, -105, 118, 102, false);
      makeHeadPart('pb-headwear', -45, -101, 112, 96, false);
    }
    this.patientHeadGroup = headContainer;
    this.patientHeadBase = { x: headPivot.x, y: headPivot.y };

    this.patient?.setAlpha(0);
    this.criticalPatient?.setAlpha(0);
    this.patientRigActive = true;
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

    // Soft ambient floor shadows beneath left wheel, center caster, and footboard
    const shRear = p(496, 944);
    const shCenter = p(1055, 1102);
    const shFoot = p(1360, 1103);
    g.fillStyle(0x8aa4b8, 0.22);
    g.fillEllipse(shRear.x, shRear.y, 72, 20);
    g.fillEllipse(shCenter.x - 14, shCenter.y, 260, 34);
    g.fillEllipse(shFoot.x, shFoot.y + 1, 130, 24);
    g.fillStyle(0x6b8498, 0.24);
    g.fillEllipse(shCenter.x + 8, shCenter.y + 1, 110, 16);
    g.fillEllipse(shFoot.x - 12, shFoot.y + 1, 70, 14);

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
    if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = requestAnimationFrame(() => {
      this.resizeFrame = requestAnimationFrame(() => {
        this.resizeFrame = 0;
        const canvas = this.game.canvas;
        const host = canvas.parentElement;
        const bounds = host?.getBoundingClientRect();
        if (!bounds || bounds.width < 1 || bounds.height < 1) return;
        // RESIZE mode owns the canvas backing store. Wait for Phaser's scale
        // manager to update it, then frame the camera from those exact pixels.
        const width = Math.max(1, canvas.width);
        const height = Math.max(1, canvas.height);
        this.applyCameraFrame(width, height);
      });
    });
  };

  private gamePointToWorld(x: number, y: number): Point {
    const view = this.cameraWorldView;
    return { x: view.x + x / Math.max(1, this.cameraViewport.width) * view.width, y: view.y + y / Math.max(1, this.cameraViewport.height) * view.height };
  }

  private applyCameraFrame(width = this.scale.width, height = this.scale.height) {
    if (!this.sys.isActive() || this.engine.tools.dragging) return;
    width = Math.max(1, width);
    height = Math.max(1, height);
    const kind = this.engine.mission.current.kind;
    const portrait = width <= 760;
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
    const appliedZoom = Phaser.Math.Clamp(zoom, .55, 1.35) * (1 + this.talkZoom * (portrait ? .12 : .36) + crisis * .1);
    const root = this.game.canvas.closest('.storybook-game');
    if (root && kind === 'interaction') {
      const style = getComputedStyle(root);
      const trayReserve = (parseFloat(style.getPropertyValue('--game-tray-height')) || 0)
        + (parseFloat(style.getPropertyValue('--game-tray-bottom')) || 0)
        + (parseFloat(style.getPropertyValue('--game-safe-bottom')) || 0)
        + (parseFloat(style.getPropertyValue('--game-field-reserve')) || 0);
      const targets = this.engine.hotspots.definitions.filter(target => this.engine.mission.current.objectives?.some(objective => objective.target === target.id));
      const lowestTarget = Math.max(...targets.map(target => target.y + target.radius));
      const projectedBottom = (lowestTarget - centerY) * appliedZoom + height / 2;
      const safeBottom = height - trayReserve - 14;
      if (Number.isFinite(lowestTarget) && projectedBottom > safeBottom) centerY += (projectedBottom - safeBottom) / appliedZoom;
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

  setToolDragPoint(point: Point | null | undefined) { this.toolDragPoint = point; }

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
    if (this.reduceMotion) return;
    const token = document.querySelector<HTMLElement>(`[data-tool-id="${id}"]`);
    if (!token || !this.textures.exists(`tool-${id}`)) return;
    const bounds = this.game.canvas.getBoundingClientRect();
    const slot = token.getBoundingClientRect();
    const end = this.gamePointToWorld((slot.x+slot.width/2-bounds.x)*this.cameraViewport.width/bounds.width,(slot.y+25-bounds.y)*this.cameraViewport.height/bounds.height);
    const sprite = this.add.image(point.x,point.y,`tool-${id}`).setDisplaySize(50,50).setDepth(35);
    this.tweens.add({targets:sprite,x:end.x,y:end.y,alpha:0,scaleX:sprite.scaleX*.65,scaleY:sprite.scaleY*.65,duration:300,ease:'Cubic.InOut',onComplete:()=>sprite.destroy()});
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

  private place(id: string, point: Point) {
    const target = this.engine.ecg.targets.find(item => item.id === id);
    const object = this.leads.get(id);
    if (!target || !object) return;
    const valid = this.engine.placeLead(id, point);
    const snapped = this.engine.ecg.targets.find(t=>t.id===this.engine.ecg.placements[id]);
    const index = this.engine.ecg.targets.indexOf(target);
    const tray = this.engine.config.ecg.layout.tray;
    this.tweens.add({ targets: object, x: snapped ? snapped.x : tray.x + index * tray.spacing, y: snapped ? snapped.y : tray.y, duration: valid ? 150 : 300, ease: 'Back.Out' });
    if (valid) object.setAlpha(1);
  }

  private makeECGBoard() {
    const objects: Phaser.GameObjects.GameObject[] = [];
    const { board: boardLayout, image: imageLayout } = this.engine.config.ecg.layout;
    const casing = this.add.graphics();
    casing.fillStyle(0x0c1b20, .5).fillRoundedRect(boardLayout.x + 7, boardLayout.y + 11, boardLayout.width, boardLayout.height, 19);
    casing.fillStyle(0xc4dfef, .99).fillRoundedRect(boardLayout.x, boardLayout.y, boardLayout.width, boardLayout.height, 18);
    casing.lineStyle(3, 0x7ca6c0, .98).strokeRoundedRect(boardLayout.x, boardLayout.y, boardLayout.width, boardLayout.height, 18);
    casing.fillStyle(0x436b87, .99).fillRoundedRect(boardLayout.x + 7, boardLayout.y + 7, boardLayout.width - 14, 37, 11);
    casing.fillStyle(0xf8fcff, .99).fillRoundedRect(boardLayout.x + 10, boardLayout.y + 47, boardLayout.width - 20, boardLayout.height - 58, 12);
    casing.lineStyle(1, 0xa2bcae, .95).strokeRoundedRect(boardLayout.x + 10, boardLayout.y + 47, boardLayout.width - 20, boardLayout.height - 58, 12);
    objects.push(casing);
    for (const [x, y] of [[boardLayout.x + 19, boardLayout.y + 18], [boardLayout.x + boardLayout.width - 19, boardLayout.y + 18], [boardLayout.x + 19, boardLayout.y + boardLayout.height - 18], [boardLayout.x + boardLayout.width - 19, boardLayout.y + boardLayout.height - 18]]) {
      objects.push(this.add.circle(x, y, 3, 0x9bb8a7, .9).setStrokeStyle(1, 0xd8ebdc, .55));
    }
    objects.push(this.add.image(imageLayout.x + imageLayout.width / 2, imageLayout.y + imageLayout.height / 2, 'ecg-chest').setDisplaySize(imageLayout.width, imageLayout.height));
    ecgPreparationArt.forEach((item, index) => {
      const x = boardLayout.x + 55, y = boardLayout.y + 86 + index * 64;
      objects.push(this.add.image(x, y, `ecg-prep-${item.id}`).setDisplaySize(42, 42));
      objects.push(this.add.text(x, y + 25, item.label, { fontFamily: 'sans-serif', fontSize: '10px', color: '#36566d' }).setOrigin(.5, 0));
    });
    const leadRail = this.add.graphics();
    leadRail.fillStyle(0xdcecf5, .96).fillRoundedRect(boardLayout.x + 100, boardLayout.y + boardLayout.height - 55, boardLayout.width - 120, 40, 10);
    leadRail.lineStyle(1, 0x9bb4a4, .95).strokeRoundedRect(boardLayout.x + 100, boardLayout.y + boardLayout.height - 55, boardLayout.width - 120, 40, 10);
    objects.push(leadRail);
    objects.push(this.add.text(boardLayout.x + 29, boardLayout.y + 12, 'ECG LEAD STATION', {fontFamily:'sans-serif',fontSize:'14px',fontStyle:'bold',color:'#ecf8ee'}));
    objects.push(this.add.text(boardLayout.x + 280, boardLayout.y + 15, 'PRACTICE MAP · NOT CLINICAL', {fontFamily:'sans-serif',fontSize:'10px',fontStyle:'bold',color:'#b7d7c3'}));
    objects.push(this.add.circle(boardLayout.x + boardLayout.width - 20, boardLayout.y + 22, 4, 0x8be3ac).setStrokeStyle(1, 0xd6ffdf, .9));
    objects.push(this.add.text(imageLayout.x - 24, imageLayout.y + 46, 'R', {fontSize:'15px',color:'#7b8c75'}));
    objects.push(this.add.text(imageLayout.x + imageLayout.width + 8, imageLayout.y + 46, 'L', {fontSize:'15px',color:'#7b8c75'}));
    objects.push(this.add.text(boardLayout.x + 26, boardLayout.y + boardLayout.height - 41, 'LEAD TRAY', {fontFamily:'sans-serif',fontSize:'10.5px',fontStyle:'bold',color:'#527387'}));
    this.ecgBoard = this.add.container(0, 0, objects).setDepth(11);
    this.leadLayer = this.add.container(0, 0).setDepth(13);
    this.leadWires = this.add.graphics().setDepth(12);
    this.engine.ecg.targets.forEach((target, index) => {
      const placed = this.engine.ecg.placed.has(target.id);
      const tray = this.engine.config.ecg.layout.tray;
      const socket = this.add.image(0, -4, `ecg-socket-${target.id}`).setDisplaySize(30, 18);
      const socketId = this.add.text(0, 10, target.label, {
        fontFamily: 'sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#234768',
      }).setOrigin(.5);
      const port = this.add.container(tray.x + index * tray.spacing, tray.y, [socket, socketId]).setVisible(false);
      this.leadPorts.set(target.id, port);
      this.leadLayer?.addAt(port, 0);
      const disc = this.add.image(0, 0, target.art ? `ecg-electrode-${target.id}` : 'ecg-leads').setDisplaySize(24, 27);
      const labelOffsets: Record<string, [number, number]> = {
        V1: [-2, -21],
        V2: [-8, -21],
        V3: [12, -19],
        V4: [-4, 21],
        V5: [-14, -22],
        V6: [12, 20],
      };
      const [lx, ly] = labelOffsets[target.id] ?? [0, index % 2 ? 20 : -21];
      const label = this.add.text(lx, ly, target.label, {fontFamily:'sans-serif',fontSize:'11px',fontStyle:'bold',color:'#274c67',stroke:'#ffffff',strokeThickness:3}).setOrigin(.5);
      const lead = this.add.container(placed ? target.x : tray.x + index * tray.spacing, placed ? target.y : tray.y, [disc, label]);
      lead.setName(target.id).setSize(26, 28);
      if (!this.engine.ecg.validated.has(target.id)) {
        lead.setInteractive({ useHandCursor: true }); this.input.setDraggable(lead);
        lead.on('pointerdown', () => { if (!this.engine.paused) { this.engine.ecg.selected = target.id; this.engine.refresh(); } });
      }
      this.leads.set(target.id, lead); this.leadLayer?.add(lead);
    });
    this.syncLeadPositions();
  }

  private syncLeadPositions(animate=false) {
    const tray=this.engine.config.ecg.layout.tray;
    this.engine.ecg.targets.forEach((lead,index)=>{
      const object=this.leads.get(lead.id);if(!object)return;
      const target=this.engine.ecg.targets.find(t=>t.id===this.engine.ecg.placements[lead.id]);
      const port = this.leadPorts.get(lead.id);
      if (port && port.visible !== !!target) {
        this.tweens.killTweensOf(port);
        port.setVisible(!!target).setScale(1);
        if (target && animate && !reducedMotion()) {
          port.setScale(.72);
          this.tweens.add({targets: port, scale: 1, duration: 200, ease: 'Back.Out'});
        }
      }
      this.tweens.killTweensOf(object);
      const x=target?.x??tray.x+index*tray.spacing,y=target?.y??tray.y;
      if (animate && !this.reduceMotion && (object.x !== x || object.y !== y)) {
        this.tweens.add({targets:object, x, y, duration:180, ease:'Cubic.Out'});
      } else object.setPosition(x,y);
      if(this.engine.ecg.validated.has(lead.id))object.disableInteractive();
    });
  }

  private clearECGBoard() {
    this.ecgBoard?.destroy(true);
    this.leadLayer?.destroy(true);
    this.leadWires?.destroy();
    this.leadWires = undefined;
    this.ecgBoard = undefined;
    this.leadLayer = undefined;
    this.leads.clear();
    this.leadPorts.clear();
  }

  /** Keep Phaser's camera and ECG hit targets in step with React mission UI. */
  private syncMissionView() {
    const kind = this.engine.mission.current.kind;
    const missionId = this.engine.mission.current.id;
    if (this.lastKind !== kind) {
      this.clearECGBoard();
      if (kind === 'placement' && window.innerWidth > 760) this.makeECGBoard();
      this.lastKind = kind;
    }
    if (this.lastMissionId !== missionId) {
      this.applyCameraFrame();
      this.lastMissionId = missionId;
    }
    if (kind === 'placement' && window.innerWidth > 760 && !this.ecgBoard) this.makeECGBoard();
    if (kind === 'placement' && window.innerWidth <= 760 && this.ecgBoard) this.clearECGBoard();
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
    if (!this.reduceMotion) {
      const t = time * 0.001;
      const pointer = this.input.activePointer;
      const px = pointer && this.scale.width > 0 ? Math.max(-1, Math.min(1, (pointer.x / this.scale.width - 0.5) * 2)) : 0;
      const layout = this.engine.config.presentation;
      const inEmergency = this.engine.emergency.alarm;
      if (this.skyOverlay && layout) {
        this.skyOverlay.x = layout.background.x + 140 + Math.sin(t * 0.14) * 42 - px * 8;
        this.skyOverlay.setAlpha(inEmergency ? 0.08 : 0.16);
      }
      if (this.curtainLeft) {
        this.curtainLeft.setRotation(Math.sin(t * 0.85) * 0.022);
        this.curtainLeft.setAlpha(inEmergency ? 0.26 : 0.46);
      }
      if (this.curtainRight) {
        this.curtainRight.setRotation(Math.sin(t * 0.72 + 1.2) * -0.024);
        this.curtainRight.setAlpha(inEmergency ? 0.26 : 0.46);
      }
      this.sunRays.forEach((ray, idx) => {
        ray.setAlpha(inEmergency ? 0.02 : (idx === 0 ? 0.08 : 0.06) + Math.sin(t * 0.6 + idx * 1.4) * 0.015);
      });
      for (const mote of this.dustMotes) {
        mote.shape.x = mote.baseX + Math.sin(t * mote.speed + mote.phase) * 14;
        mote.shape.y = mote.baseY + Math.cos(t * mote.speed * 0.8 + mote.phase) * 10;
        mote.shape.setAlpha(0.18 + 0.14 * Math.sin(t * 1.2 + mote.phase));
      }
    }
    const kind = this.engine.mission.current.kind;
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
    const replyAge = time - this.replyAt;
    const speaking = !this.reduceMotion && current.id === 'PATIENT_INFORMATION' && replyAge < 1600;
    const speechWeight = speaking ? Math.sin(replyAge / 1600 * Math.PI) : 0;
    const nod = speechWeight * Math.sin(replyAge / 1600 * Math.PI * 3);
    const breathing = this.reduceMotion ? 0 : this.motion.breath;
    const neck = this.reduceMotion ? 0 : this.motion.neckLift;
    const responseAge = (time - this.patientResponseAt) / 480;
    const responsePulse = this.reduceMotion || responseAge >= 1 ? 0 : Math.sin(Math.PI * responseAge) ** 2;
    if (this.patientRigActive) {
      for (const part of this.patientTintableParts) part.setTint(skinTint);
      const liftY = breathing * 1.55;
      const scaleDelta = breathing * .005;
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
          this.patientHeadBase.x + tremor,
          this.patientHeadBase.y - neck * .58 + responsePulse * 1.4,
        );
        this.patientHeadGroup.setRotation(neck * .005 + responsePulse * .018 + nod * .029);
      }
      const browLift = patient.condition === 'critical' ? -2.2 : patient.breathing !== 'normal' ? -0.9 : 0;
      const inCrisisExpression = patient.condition === 'critical' && patient.animation !== 'recovering';
      this.patientBrowLayers.forEach((brow, idx) => {
        brow.img.setY(brow.baseY + browLift - Math.abs(nod) * 1.8 - responsePulse * 1.1);
        brow.img.setRotation(inCrisisExpression ? (idx === 0 ? -0.075 : 0.085) : 0);
      });
      if (this.patientMouthLayer) {
        this.patientMouthLayer.img.setFlipY(inCrisisExpression);
        this.patientMouthLayer.img.setScale(
          this.patientMouthLayer.img.scaleX,
          this.patientMouthLayer.baseScaleY * (speaking ? 1 + speechWeight * (.32 * Math.sin(replyAge / 54) + .12 * Math.sin(replyAge / 30)) : inCrisisExpression ? .68 : 1 + Math.max(0, breathing) * .035),
        );
        this.patientMouthLayer.img.setY(this.patientMouthLayer.baseY + (inCrisisExpression ? 1.8 : 0));
      }
      if (!this.reduceMotion && time >= this.nextBlinkAt) {
        this.blinkStart = time;
        this.nextBlinkAt = time + (inCrisisExpression ? 1850 : 3200) + Math.random() * 1900;
      }
      const blink = this.reduceMotion ? 0 : blinkAt(time - this.blinkStart);
      for (const eye of this.patientEyeLayers) {
        eye.img.setScale(eye.img.scaleX, eye.baseScaleY * (1 - blink)).setAlpha(1 - blink ** 3);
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
    if (!this.reduceMotion && !this.engine.paused && (patient.breathing === 'labored' || patient.breathing === 'severe') && patient.animation !== 'recovering') {
      const patientFrame = this.engine.config.presentation?.patient;
      if (patientFrame) {
        const waveCycle = (breathing / 2 + 1) * .5;
        const waveColor = patient.breathing === 'severe' ? 0xe88f75 : 0x7bc2e8;
        const cx = patientFrame.x;
        const cy = patientFrame.y - 52;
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
    if (canShowSprite && toolPoint) {
      const visual = activeTool?.visual;
      const size = pending ? visual?.contactSize : visual?.heldSize;
      const offset = pending ? visual?.contactOffset : visual?.heldOffset;
      const lift = pending ? 0 : 5;
      const anchor = pending ? visual?.contactAnchor : visual?.heldAnchor;
      const effect = visual?.contactEffect;
      const age = pending ? pending.total - pending.remaining : 0;
      const progress = !pending || this.reduceMotion ? 1 : Math.min(1, age / Math.max(1, pending.total));
      const settle = this.reduceMotion ? 0 : Math.max(0, 1 - age / 165) ** 2;
      const scan = Math.sin(progress * Math.PI * 2) * Math.sin(progress * Math.PI);
      const pressure = effect === 'pressure' ? Math.sin(progress * Math.PI) * .09 : 0;
      const puff = 1 + pressure - .13 * settle;
      const tilt = effect === 'listen' ? scan * 8 : effect === 'sensor' ? -settle * 12 : 0;
      const sweep = effect === 'inspect' ? scan * 5 : 0;
      this.toolGhost?.setTexture(texture).setOrigin(anchor?.x ?? .5,anchor?.y ?? .5)
        .setDisplaySize((size?.x ?? 72) * puff, (size?.y ?? 72) * puff)
        .setAlpha(pending ? 1 : .94)
        .setPosition(toolPoint.x + (offset?.x ?? 11) + sweep, toolPoint.y + (offset?.y ?? -17) - lift - 12 * settle)
        .setAngle(pending ? (visual?.contactAngle ?? 0) + tilt : this.engine.tools.dragging ? Phaser.Math.Clamp(pointer.velocity.x / 18, -9, 9) : 0)
        .setVisible(true);
      this.toolGhostLabel?.setVisible(false);
    } else {
      this.toolGhost?.setVisible(false);
      if (showTool && activeTool && toolPoint) this.toolGhostLabel?.setText(activeTool.name).setPosition(toolPoint.x + 25, toolPoint.y - 18).setVisible(true);
      else this.toolGhostLabel?.setVisible(false);
    }
    if (kind === 'interaction') {
      const pointerPreview = this.engine.tools.dragging && dragPoint ? this.engine.previewAt(dragPoint) : null;
      const nextObjective = this.engine.mission.current.objectives?.find(objective => !this.engine.mission.completed.has(objective.id));
      const firstInteraction = this.engine.config.missions.find(mission => mission.kind === 'interaction' && mission.objectives?.length);
      const onboardingObjective = firstInteraction?.objectives?.[0];
      const onboardingActive = firstInteraction?.id === this.engine.mission.current.id
        && Boolean(onboardingObjective && !this.engine.mission.completed.has(onboardingObjective.id));
      for (const hotspot of this.engine.hotspots.definitions) {
        const pending = this.engine.interaction.pending?.objective.target === hotspot.id;
        const isNextTarget = nextObjective?.target === hotspot.id;
        const candidate = this.engine.previewAt({ x: hotspot.x, y: hotspot.y });
        const validDrop = (this.engine.tools.dragging || Boolean(this.engine.tools.selected)) && candidate.outcome === 'valid';
        const hinted = this.engine.hints.visible && Boolean(this.engine.tools.selected) && candidate.outcome === 'valid';
        const hovered = Boolean(this.engine.tools.dragging && pointerPreview?.targetId === hotspot.id);
        // PatientHotspotLayer owns the interview target until the timed interaction begins.
        const talkTarget = validDrop && actionToolId === 'interview';
        if (hovered && validDrop && !talkTarget && !this.reduceMotion) {
          graphics.lineStyle(3.5, 0x45b4e8, 0.78).strokeCircle(hotspot.x, hotspot.y, hotspot.radius + 9 + Math.sin(time / 120) * 2.5);
        }
        const name = this.hotspotLabels.get(hotspot.id);
        const focused = this.engine.tools.dragging || Boolean(this.engine.tools.selected) || this.engine.hints.visible || (onboardingActive && onboardingObjective?.target === hotspot.id);
        const showFocus = this.debug || validDrop || pending || hinted || hovered || (isNextTarget && focused);
        const showName = this.debug || hinted;
        if (name) {
          name.setText(isNextTarget && !pending && focused ? `NEXT · ${hotspot.label}` : hotspot.label);
          const view = this.cameraWorldView;
          const padding = 10;
          const preferredX = hotspot.x + hotspot.radius + 10 + name.width <= view.x + view.width - padding
            ? hotspot.x + hotspot.radius + 10
            : hotspot.x - hotspot.radius - 10 - name.width;
          const minX = view.x + padding;
          const maxX = Math.max(minX, view.x + view.width - name.width - padding);
          const minY = view.y + name.height / 2 + padding;
          const maxY = Math.max(minY, view.y + view.height - name.height / 2 - padding);
          name.setPosition(Phaser.Math.Clamp(preferredX, minX, maxX), Phaser.Math.Clamp(hotspot.y, minY, maxY));
          name.setVisible(showName).setAlpha(pending ? .55 : hovered ? 1 : .92);
        }
        if (this.debug || pending || (this.engine.tools.dragging && showFocus && !talkTarget)) {
          const passiveNext = isNextTarget && !focused && !pending;
          const color = pending || validDrop || (isNextTarget && !hovered) ? 0x79c7ed : hovered && pointerPreview?.outcome !== 'valid' ? 0xf07c70 : 0x9ad9ba;
          if (passiveNext) {
            const pulse = this.reduceMotion ? 0 : Math.sin(time / 420) * 1.5;
            graphics.fillStyle(color, .85).fillCircle(hotspot.x, hotspot.y, 5 + pulse);
            graphics.lineStyle(1, color, .45).strokeCircle(hotspot.x, hotspot.y, 11 + pulse);
          } else {
            const pulse = this.reduceMotion ? 0 : Math.sin(time / 125) * 3;
            const radius = hotspot.radius + pulse;
            if (!pending) {
              graphics.lineStyle(validDrop || hovered ? 3 : 2, color, .92).strokeCircle(hotspot.x, hotspot.y, radius);
            }
          }
        }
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
          graphics.lineStyle(7, 0xfffefb, 0.94).strokeCircle(target.x, target.y, target.radius + 6);
          graphics.lineStyle(4.5, 0xd6eefc, 0.96).strokeCircle(target.x, target.y, target.radius + 6);
          graphics.beginPath();
          graphics.lineStyle(4.5, 0x2f94d1, 1).arc(target.x, target.y, target.radius + 6, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2).strokePath();
        }
      }
    }
    if (kind === 'placement' && window.innerWidth > 760) for (const target of this.engine.ecg.targets) {
      const emphasized = this.engine.hints.visible || this.debug || this.engine.ecg.validated.has(target.id);
      graphics.lineStyle(emphasized ? 2 : 1, this.engine.ecg.validated.has(target.id) ? 0x347b62 : 0x63849a, emphasized ? .9 : .55).strokeCircle(target.x,target.y,target.snapRadius);
      graphics.lineStyle(1,this.engine.ecg.validated.has(target.id) ? 0x347b62 : 0x63849a,emphasized ? .8 : .45).lineBetween(target.x-6,target.y,target.x+6,target.y).lineBetween(target.x,target.y-6,target.x,target.y+6);
      this.leads.get(target.id)?.setScale(this.engine.ecg.selected === target.id ? 1.15 : 1);
    }
    this.leadWires?.clear();
    if (kind === 'placement' && this.leadWires) this.engine.ecg.targets.forEach((lead, index) => {
      if (!this.engine.ecg.placed.has(lead.id)) return;
      const object = this.leads.get(lead.id);
      if (!object) return;
      const tray = this.engine.config.ecg.layout.tray;
      const path = new Phaser.Curves.CubicBezier(new Phaser.Math.Vector2(object.x, object.y + 8), new Phaser.Math.Vector2(object.x + 10, object.y + 85), new Phaser.Math.Vector2(tray.x + index * tray.spacing, tray.y - 45), new Phaser.Math.Vector2(tray.x + index * tray.spacing, tray.y - 4));
      this.leadWires!.lineStyle(4.5, 0x234768, .82);
      path.draw(this.leadWires!, 30);
      this.leadWires!.lineStyle(2.7, Phaser.Display.Color.HexStringToColor(lead.art?.color ?? '#587d96').color, 1);
      path.draw(this.leadWires!, 30);
    });
    this.game.canvas.style.cursor = this.engine.tools.dragging ? 'grabbing' : 'default';
  }
}
