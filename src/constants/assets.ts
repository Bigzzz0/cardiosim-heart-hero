/**
 * Centralized Asset Registry for CardioSim
 * 
 * Provides type-safe path references for all runtime images and media.
 * Keep paths aligned with public/assets/ directory structure.
 */

import suppliedECGArt from '../game/suppliedECGArt.json';
import reflectionArt from '../game/reflectionArt.json';

export const ASSETS = {
  reflection: {
    labFlask: reflectionArt.assets.find(asset => asset.id === 'lab')!.file,
    edemaPressure: reflectionArt.assets.find(asset => asset.id === 'pressure')!.file,
  },
  /**
   * Room and environment backgrounds
   */
  environments: {
    patientRoom: '/assets/environments/web/patient-room.webp',
    caseSelectionBg: '/assets/environments/case-selection-bg.webp',
  },

  /**
   * Patient sprites and bed layers across cases
   */
  patients: {
    patientCharacter: '/assets/patients/patient-character.webp',
    patientCase02: '/assets/patients/patient-case-02.webp',
    patientCase02Bed: '/assets/patients/web/patient-case-02-bed.webp',
    patientCase02Pillow: '/assets/patients/patient-case-02-pillow.webp',
  },

  /**
   * Clinical Handover & Bedside Information (from 03_รับข้อมูลผู้ป่วย)
   */
  handover: {
    syringe: '/assets/clinical-handover/play/syringe.webp',
    playStethoscope: '/assets/clinical-handover/play/stethoscope.webp',
    playToolbar: '/assets/clinical-handover/play/equipment-tray.webp',
    sceneOverview: '/assets/clinical-handover/handover-scene-full.webp',
    examMagnifier: '/assets/clinical-handover/exam-magnifier.webp',
    examPoint: '/assets/clinical-handover/hotspot-exam-magnifier.webp',
    progressTrack: '/assets/clinical-handover/progress-track.webp',
    progressFill: '/assets/clinical-handover/progress-fill.webp',
    actionToolbar: '/assets/clinical-handover/action-toolbar.webp',
    patientDialog: '/assets/clinical-handover/patient-dialog.webp',
    bedsideMonitor: '/assets/clinical-handover/bedside-monitor.webp',
    orderSheet: '/assets/clinical-handover/order-sheet.webp',
    clipboardWithPen: '/assets/clinical-handover/patient-clipboard-pen.webp',
    monitorWithArm: '/assets/clinical-handover/patient-monitor-arm.webp',
    ehrRecordFolder: '/assets/clinical-handover/ehr-record-folder.webp',
    crisisAlertScene: '/assets/clinical-handover/crisis-alert-scene.webp',
    bannerGold: '/assets/clinical-handover/ui-pill-banner-gold.webp',
    progressBarGold: '/assets/clinical-handover/ui-progressbar-gold.webp',
  },

  /**
   * ECG / EKG Minigame assets (from 04_EKG)
   */
  ecg: {
    playTorso: '/assets/ecg/play/torso-with-ribs.webp',
    chestLeads: suppliedECGArt.leads,
    limbLeads: suppliedECGArt.limbLeads,
    minigameBoard: '/assets/ecg/ecg-minigame-board.webp',
    leadCables6: '/assets/ecg/ecg-leads-6cables.webp',
    torsoRibcage: '/assets/ecg/torso-ribcage.webp',
    chestLeadsOverlay: '/assets/ecg/chest-leads-overlay.webp',
    equipmentTray: '/assets/ecg/equipment-tray.webp',
    /** Individual Limb Clamps (คีมหนีบขั้วแขนขาแยกแต่ละสีสำหรับลากวาง) */
    clamps: {
      purple: '/assets/ecg/items/clamp-purple.webp',
      orange: '/assets/ecg/items/clamp-orange.webp',
      blue: '/assets/ecg/items/clamp-blue.webp',
      green: '/assets/ecg/items/clamp-green.webp',
      yellow: '/assets/ecg/items/clamp-yellow.webp',
      red: '/assets/ecg/items/clamp-red.webp',
    },
    /** Individual equipment items on the prep tray */
    tray: {
      cottonJar: '/assets/ecg/items/cotton-jar.webp',
      alcoholCleanser: '/assets/ecg/items/alcohol-cleanser.webp',
      electrodeGel: '/assets/ecg/items/electrode-gel.webp',
      firstAidBox: '/assets/ecg/items/first-aid-box.webp',
    },
  },

  /**
   * UI illustrations, branding, and interactive button states
   */
  ui: {
    cover: '/assets/ui/cover.webp',
    coverBackdrop: '/assets/ui/web/cover-backdrop.webp',
    coverLogoHd: '/assets/ui/cover-logo-hd.webp',
    cardioSimLogoHd: '/assets/ui/web/cardiosim-logo.webp',
    coverFirstaid: '/assets/ui/cover-asset-firstaid.webp',
    coverBandaid: '/assets/ui/cover-asset-bandaid.webp',
    coverPills: '/assets/ui/cover-asset-pills.webp',
    login: '/assets/ui/login.webp',
    loginBackdrop: '/assets/ui/web/login-backdrop.webp',
    loginClipboard: '/assets/ui/login-clipboard.webp',
    loginHeart: '/assets/ui/login-heart.webp',
    loginLogo: '/assets/ui/login-logo.webp',
    logo: '/assets/ui/logo.webp',
    certificateFrame: '/assets/ui/certificate-frame.webp',
    btnStart: '/assets/ui/btn-start.webp',
    btnAction1: '/assets/ui/btn-action-1.webp',
    btnAction2: '/assets/ui/btn-action-2.webp',
    btnAction3: '/assets/ui/btn-action-3.webp',
    startIdle: '/assets/ui/start-idle.webp',
    startHover: '/assets/ui/start-hover.webp',
    startPressed: '/assets/ui/start-pressed.webp',
    caseBoard: '/assets/ui/case-board.webp',
    caseCards: {
      card1: '/assets/ui/case-cards/case-card-1.webp',
      card2: '/assets/ui/case-cards/case-card-2.webp',
      card3: '/assets/ui/case-cards/case-card-3.webp',
      card4: '/assets/ui/case-cards/case-card-4.webp',
      card5: '/assets/ui/case-cards/case-card-5.webp',
      card6: '/assets/ui/case-cards/case-card-6.webp',
      badge1: '/assets/ui/case-cards/case-badge-1.webp',
      badge2: '/assets/ui/case-cards/case-badge-2.webp',
      badge3: '/assets/ui/case-cards/case-badge-3.webp',
      badge4: '/assets/ui/case-cards/case-badge-4.webp',
      badge5: '/assets/ui/case-cards/case-badge-5.webp',
      badge6: '/assets/ui/case-cards/case-badge-6.webp',
    },
    caseButtonIdle: '/assets/ui/case-button-idle.webp',
    caseButtonHover: '/assets/ui/case-button-hover.webp',
    caseButtonPressed: '/assets/ui/case-button-pressed.webp',
    caseNextArrowIdle: '/assets/ui/case-next-arrow-idle.webp',
    caseNextArrowHover: '/assets/ui/case-next-arrow-hover.webp',
    caseNextArrowPressed: '/assets/ui/case-next-arrow-pressed.webp',
  },

  /**
   * Hospital equipment and stage props
   */
  props: {
    nurseCharacter: '/assets/props/nurse-character.webp',
  },

  /**
   * Layered 2D skeletal rig parts for the interactive animated nurse
   */
  nurseRig: {
    backHair: '/assets/nurse-rig/web/back_hair.webp',
    closedLashL: '/assets/nurse-rig/web/closed_lash_l.webp',
    closedLashR: '/assets/nurse-rig/web/closed_lash_r.webp',
    ears: '/assets/nurse-rig/web/ears.webp',
    eyebrowL: '/assets/nurse-rig/web/eyebrow_l.webp',
    eyebrowR: '/assets/nurse-rig/web/eyebrow_r.webp',
    eyelashL: '/assets/nurse-rig/web/eyelash_l.webp',
    eyelashR: '/assets/nurse-rig/web/eyelash_r.webp',
    eyewhiteL: '/assets/nurse-rig/web/eyewhite_l.webp',
    eyewhiteR: '/assets/nurse-rig/web/eyewhite_r.webp',
    face: '/assets/nurse-rig/web/face.webp',
    frontHair: '/assets/nurse-rig/web/front_hair.webp',
    hairwear: '/assets/nurse-rig/web/hairwear.webp',
    handwearL: '/assets/nurse-rig/web/handwear_l.webp',
    handwearRForearm: '/assets/nurse-rig/web/handwear_r_forearm.webp',
    handwearRHand: '/assets/nurse-rig/web/handwear_r_hand.webp',
    handwearRUpper: '/assets/nurse-rig/web/handwear_r_upper.webp',
    headwear: '/assets/nurse-rig/web/headwear.webp',
    iridesL: '/assets/nurse-rig/web/irides_l.webp',
    iridesR: '/assets/nurse-rig/web/irides_r.webp',
    mouthClosed: '/assets/nurse-rig/web/mouth_closed.webp',
    mouthMid: '/assets/nurse-rig/web/mouth_mid.webp',
    mouthO: '/assets/nurse-rig/web/mouth_o.webp',
    mouthOpen: '/assets/nurse-rig/web/mouth_open.webp',
    neck: '/assets/nurse-rig/web/neck.webp',
    nose: '/assets/nurse-rig/web/nose.webp',
    topwear: '/assets/nurse-rig/web/topwear.webp',
    topwearBadge: '/assets/nurse-rig/web/topwear_badge.webp',
    topwearSleeveL: '/assets/nurse-rig/web/topwear_sleeve_l.webp',
    topwearSleeveR: '/assets/nurse-rig/web/topwear_sleeve_r.webp',
    props: {
      clipboard: '/assets/nurse-rig/props/prop_clipboard.webp',
      edema: '/assets/nurse-rig/props/prop_edema.webp',
      firstaid: '/assets/nurse-rig/props/prop_firstaid.webp',
      lab: '/assets/nurse-rig/props/prop_lab.webp',
      stetho: '/assets/nurse-rig/props/prop_stetho.webp',
      syringe: '/assets/nurse-rig/props/prop_syringe.webp',
    },
  },

  nurse2: {
    backHair: '/assets/nurse-2/back_hair.webp',
    closedLashL: '/assets/nurse-2/closed_lash_l.webp',
    closedLashR: '/assets/nurse-2/closed_lash_r.webp',
    earsL: '/assets/nurse-2/ears_l.webp',
    earsR: '/assets/nurse-2/ears_r.webp',
    eyebrowL: '/assets/nurse-2/eyebrow_l.webp',
    eyebrowR: '/assets/nurse-2/eyebrow_r.webp',
    eyelashL: '/assets/nurse-2/eyelash_l.webp',
    eyelashR: '/assets/nurse-2/eyelash_r.webp',
    eyewhiteL: '/assets/nurse-2/eyewhite_l.webp',
    eyewhiteR: '/assets/nurse-2/eyewhite_r.webp',
    face: '/assets/nurse-2/face.webp',
    frontHair: '/assets/nurse-2/front_hair.webp',
    handwearD0Forearm: '/assets/nurse-2/handwear_d0_forearm.webp',
    handwearD0Hand: '/assets/nurse-2/handwear_d0_hand.webp',
    handwearD0Upper: '/assets/nurse-2/handwear_d0_upper.webp',
    handwearD1Forearm: '/assets/nurse-2/handwear_d1_forearm.webp',
    handwearD1Hand: '/assets/nurse-2/handwear_d1_hand.webp',
    headwear: '/assets/nurse-2/headwear.webp',
    iridesL: '/assets/nurse-2/irides_l.webp',
    iridesR: '/assets/nurse-2/irides_r.webp',
    mouth: '/assets/nurse-2/mouth.webp',
    mouthClosed: '/assets/nurse-2/mouth_closed.webp',
    mouthMid: '/assets/nurse-2/mouth_mid.webp',
    mouthO: '/assets/nurse-2/mouth_o.webp',
    mouthOpen: '/assets/nurse-2/mouth_open.webp',
    neck: '/assets/nurse-2/neck.webp',
    nose: '/assets/nurse-2/nose.webp',
    objects: '/assets/nurse-2/objects.webp',
    topwear: '/assets/nurse-2/topwear.webp',
    topwearBadge: '/assets/nurse-2/topwear_badge.webp',
  },

  clinicMotion: {
    bgSkyClouds: '/assets/clinic-motion/web/bg_sky_clouds.webp',
    bgCurtainLeft: '/assets/clinic-motion/bg_curtain_left.webp',
    bgCurtainRight: '/assets/clinic-motion/bg_curtain_right.webp',
    edemaHand: '/assets/clinic-motion/edema_hand.webp',
    edemaSkin: '/assets/clinic-motion/edema_skin.webp',
    edemaDent: '/assets/clinic-motion/edema_dent.webp',
    labFlask: '/assets/clinic-motion/lab_flask.webp',
    labLiquid: '/assets/clinic-motion/lab_liquid.webp',
    syrBarrel: '/assets/clinic-motion/syr_barrel.webp',
    syrPlunger: '/assets/clinic-motion/syr_plunger.webp',
    syrLiquid: '/assets/clinic-motion/syr_liquid.webp',
    stethoChest: '/assets/clinic-motion/stetho_chest.webp',
    stethoEarL: '/assets/clinic-motion/stetho_ear_l.webp',
    stethoEarR: '/assets/clinic-motion/stetho_ear_r.webp',
    stethoTubing: '/assets/clinic-motion/stetho_tubing.webp',
    boxBody: '/assets/clinic-motion/box_body.webp',
    boxLid: '/assets/clinic-motion/box_lid.webp',
    chartBoard: '/assets/clinic-motion/chart_board.webp',
    chartClip: '/assets/clinic-motion/chart_clip.webp',
    chartPaper: '/assets/clinic-motion/chart_paper.webp',
  },

  patientBed: {
    bedFootboard: '/assets/patient-bed/bed_footboard.webp',
    bedFrameAndHeadboard: '/assets/patient-bed/bed_frame_and_headboard.webp',
    bedMattress: '/assets/patient-bed/bed_mattress.webp',
    bedRailBackrestFar: '/assets/patient-bed/bed_rail_backrest_far.webp',
    bedRailBackrestNear: '/assets/patient-bed/bed_rail_backrest_near.webp',
    bedRailFar: '/assets/patient-bed/bed_rail_far.webp',
    bedRailFront: '/assets/patient-bed/bed_rail_front.webp',
    bedWheelCenter: '/assets/patient-bed/bed_wheel_center.webp',
    bedWheelLeft: '/assets/patient-bed/bed_wheel_left.webp',
    bedWheelRight: '/assets/patient-bed/bed_wheel_right.webp',
    backHair: '/assets/patient-bed/patient_back_hair.webp',
    blanket: '/assets/patient-bed/patient_blanket.webp',
    ears: '/assets/patient-bed/patient_ears.webp',
    eyebrowL: '/assets/patient-bed/patient_eyebrow_l.webp',
    eyebrowR: '/assets/patient-bed/patient_eyebrow_r.webp',
    eyelashL: '/assets/patient-bed/patient_eyelash_l.webp',
    eyelashR: '/assets/patient-bed/patient_eyelash_r.webp',
    eyewhiteL: '/assets/patient-bed/patient_eyewhite_l.webp',
    eyewhiteR: '/assets/patient-bed/patient_eyewhite_r.webp',
    face: '/assets/patient-bed/patient_face.webp',
    frontHair: '/assets/patient-bed/patient_front_hair.webp',
    handwear: '/assets/patient-bed/patient_handwear.webp',
    headwear: '/assets/patient-bed/patient_headwear.webp',
    iridesL: '/assets/patient-bed/patient_irides_l.webp',
    iridesR: '/assets/patient-bed/patient_irides_r.webp',
    maleBackHair: '/assets/patient-bed/patient_male_back_hair.webp',
    maleEyebrowL: '/assets/patient-bed/patient_male_eyebrow_l.webp',
    maleEyebrowR: '/assets/patient-bed/patient_male_eyebrow_r.webp',
    maleFacial: '/assets/patient-bed/patient_male_facial.webp',
    maleFrontHair: '/assets/patient-bed/patient_male_front_hair.webp',
    mouth: '/assets/patient-bed/patient_mouth.webp',
    neck: '/assets/patient-bed/patient_neck.webp',
    nose: '/assets/patient-bed/patient_nose.webp',
    pillow: '/assets/patient-bed/patient_pillow.webp',
    topwear: '/assets/patient-bed/patient_topwear.webp',
  },

} as const;

export type AssetRegistry = typeof ASSETS;

/** The wide copy is only for large or dense screens; everyone else gets the 1920 px one. */
export const wardBackdropSet = `${ASSETS.ui.loginBackdrop} 1920w, /assets/ui/web/login-backdrop-wide.webp 2560w`;
