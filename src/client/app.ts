// The game shell: renderer, track scene, lighting moods, sound, input and the
// screen flow (title menu → race → results), plus debug hooks.

import * as THREE from 'three';
import { DT } from '../shared/config/constants.ts';
import { SURFACES, Surface } from '../shared/config/surfaces.ts';
import { cloneTuning, DEFAULT_TUNING, type CarTuning } from '../shared/config/tuning.ts';
import { boardKey, LEAGUE_NAMES, LEAGUES, leagueOf, leagueTuning } from '../shared/game/leagues.ts';
import { DEFAULT_TRACK, TRACKS, TRACK_LIST, raceLaps, registerTrack, trackDef, trackName } from '../shared/track/defs/index.ts';
import type { Track } from '../shared/track/types.ts';
import { Ev } from '../shared/sim/events.ts';
import { copyInput, NEUTRAL_INPUT, type CarInput } from '../shared/sim/input.ts';
import { resetProgress } from '../shared/sim/race.ts';
import { RacePhase, respawnCar, standings } from '../shared/sim/world.ts';
import { AudioSystem, type MuteScope } from './audio/audio.ts';
import { EngineSound } from './audio/engine.ts';
import {
  Crowd, playBackfire, playDebris, playExplosion, playFanfare, playImpact, playLanding, playLaunch, playMineDrop, playRepair,
  playSplash, playStartBeep, playTurbo, playUi, playWhoosh, playZap, TyreSound, TyreSurface,
} from './audio/sfx.ts';
import { ShotKind, WEAPON } from '../shared/sim/weapons.ts';
import type { CarState } from '../shared/sim/car.ts';
import { installDebugApi } from './debug/debugApi.ts';
import { buildTrackDebugView } from './debug/trackDebugView.ts';
import { isTuned, loadSavedTuning, openTuningPanel, type TuningPanel } from './debug/tuningPanel.ts';
import { Online, OnlineSession } from './game/online.ts';
import { attractSession, RaceSession } from './game/raceSession.ts';
import type { GameSession } from './game/session.ts';
import { lightsOn, RaceView } from './game/raceView.ts';
import { DIFFICULTIES, loadSettings, saveSettings, type RaceSettings } from './game/settings.ts';
import { keysLabel, loadControls, type KeyBinding } from './input/bindings.ts';
import { ControlsScreen } from './ui/screens/controls.ts';
import { DriveAudio } from './audio/driveSfx.ts';
import { crateSounds } from './audio/crateSfx.ts';
import { lockBeeps, specialSounds } from './audio/specialSfx.ts';
import { noteCratePickups } from './ui/screens/crateHud.ts';
import { TouchControls } from './input/touch.ts';
import { copyLink, IOS, MOBILE } from './native.ts';
import { Haptics, PULSE } from './input/haptics.ts';
import { feelItems } from './game/feelOptions.ts';
import { SlowMotion } from './game/slowMotion.ts';
import { Podium, type PodiumEntry } from './render/podium.ts';
import { drawPodiumUi, type PodiumTag } from './ui/screens/podium.ts';
import { IOSMenu } from './ui/iosMenu.ts';
import { TextBridge } from './input/textBridge.ts';
import { drawHelp } from './ui/screens/help.ts';
import { RecordsScreen } from './ui/screens/records.ts';
import { ReplayRecorder, specProblem } from '../shared/game/records.ts';
import { trackRace } from './analytics.ts';
import { loadLocalRecords, noteLap, noteRace, submitRecord } from './game/records.ts';
import { ghostChoiceFor, TimeTrial, timeTrialItems } from './game/timeTrial.ts';
import { saveMyGhost } from './game/ghostStore.ts';
import { LapTape } from '../shared/game/ghost.ts';
import { dailyMenuLabel, DailyInfo, DailyRun } from './game/daily.ts';
import { drawDaily } from './ui/screens/daily.ts';
import type { RecordEntry } from '../shared/game/records.ts';
import { loadMedals, medalTotals, noteMedalLap } from './game/medals.ts';
import { Achievements } from './game/achievements.ts';
import type { AchInput, RaceSummary } from './game/achievementRules.ts';
import { AchievementsScreen } from './ui/screens/achievements.ts';
import { CAR_COLORS } from '../shared/game/roster.ts';
import { isUnlocked, loadPaintChoice, paintById, savePaintChoice, setActivePaint } from './game/paints.ts';
import { PaintShopScreen } from './ui/screens/paintShop.ts';
import { Showroom } from './render/showroom.ts';
import { MEDAL_COLORS, MEDAL_NAMES, medalTimes } from '../shared/game/medals.ts';
import { BannerQueue } from './ui/banners.ts';
import { cleanName, PROTOCOL_VERSION } from '../shared/net/protocol.ts';
import { VERSION } from './version.ts';
import { UpdateCheck } from './net/update.ts';
import { shareOrigin } from './net/server.ts';
import { InputManager, type LocalPlayerInput } from './input/inputManager.ts';
import { Nav, type NavState } from './input/nav.ts';
import type { Params } from './params.ts';
import { animTime } from './render/materials.ts';
import { MOODS, moodById, type Mood } from './render/mood.ts';
import { PALETTE_MODE_NAMES, PaletteMode, type PaletteModeId } from './render/palette.ts';
import { buildProps } from './render/props.ts';
import { RetroRenderer } from './render/renderer.ts';
import { buildScenery } from './render/scenery.ts';
import { buildTown } from './render/town.ts';
import { buildTrackLife } from './render/trackLife.ts';
import { contactShadows } from './render/grounding.ts';
import { batchStatic } from './render/batch.ts';
import { Music, MUSIC_MODES, type MusicMode, type MusicScene } from './audio/music.ts';
import { drawCredits } from './ui/screens/credits.ts';
import { buildIndustry, type SteamSource } from './render/industry.ts';
import { themeOf } from './render/theme.ts';
import { buildTrackView } from './render/trackMesh.ts';
import { TrackEditor, type EditorHost } from './editor/editor.ts';
import { addFromCode, deleteTrack, myTracks, playable, saveTrack, savedDef, type SavedTrack } from './editor/myTracks.ts';
import { canonicalDef, decodeTrack, encodeTrack, isCustomId } from '../shared/track/custom.ts';
import { countPlay, liked, likeTrack, listTracks, publishTrack, type PublishedTrack, type TrackPage, type TrackSort } from './net/tracksApi.ts';
import type { TrackDef } from '../shared/track/types.ts';
import { drawText, LINE_H, textWidth } from './ui/font.ts';
import { cycle, Menu, type MenuEvents, type MenuItem } from './ui/menu.ts';
import { cupWeatherNote, roomWeather, roomWeatherItem, snowyTrack, weatherNote, weatherSettingItem } from './game/weatherUi.ts';
import { weatherOf } from '../shared/game/weather.ts';
import { WeatherLight } from './render/weather.ts';
import { RainSound } from './audio/rain.ts';
import { drawWeatherCue } from './ui/weatherCue.ts';
import { drawCountdown, drawPlayerHud, formatTime, Minimap } from './ui/screens/hud.ts';
import { drawLockWarning } from './ui/screens/specialHud.ts';
import { drawResults } from './ui/screens/results.ts';
import { connText, drawLobby, inviteLink, pingColor } from './ui/screens/lobby.ts';
import { drawLogo, logoBottom } from './ui/screens/title.ts';
import { drawStandings, ShopScreen, type ShopContext } from './ui/screens/shop.ts';
import {
  humanDrivers, isOver, leader, loadCup, newChampionship, nextRaceSpec, saveCup, settleRace, standingsRows, type Championship,
} from './game/championship.ts';
import { buy, modelOf } from '../shared/game/shop.ts';
import { DIVISIONS, endSeason, loadCareer, newCareer, saveCareer, type Career } from './game/career.ts';
import { drawSeasonEnd } from './ui/screens/season.ts';
import { duelText, rivalCar, rivalLine } from './game/rival.ts';
import { TOUR_MAX, type RaceSpec, type RoomInfo } from '../shared/net/protocol.ts';
import { CATCH_UP, farBehind, leaderDistance } from '../shared/sim/catchUp.ts';
import { setBoostPadsLit } from './render/boostMesh.ts';
import { elimLapsLabel, raceModeItem, roomElimNote, roomModeItem } from './game/elimUi.ts';
import { allOut, canSkip, drawElimNews, drawElimWatching, spectateCars } from './ui/screens/elimHud.ts';
import { ElimSfx } from './audio/elimSfx.ts';
import { isElimination } from '../shared/game/raceMode.ts';
import { SCHOOL_BAR, SchoolRun, type SchoolHost } from './game/school/schoolRun.ts';
import { makeLessons } from './game/school/lessons.ts';
import { getTrack } from '../shared/track/builder.ts';
import { allDone, FIRST_VISIT, loadSchool, nextLesson, saveSchool, type SchoolSave } from './game/school/progress.ts';
import { makeLabels, type Device } from './game/school/prompts.ts';
import { SCHOOL, SCHOOL_ID } from '../shared/track/defs/school.ts';

const SHADOW_HALF = 62;
/** Graphics levels: high, medium, low. Shadow map size 0 = no shadows. */
const QUALITY_NAMES = ['HIGH', 'MEDIUM', 'LOW'];
const QUALITY_SHADOW = [2048, 1024, 0];
const QUALITY_PARTICLES = [1, 0.7, 0.45];
const AUTO_QUALITY_KEY = 'megacars.autoQuality';
/** Below this frame rate (over a few seconds of racing) AUTO steps down. */
const AUTO_MIN_FPS = 45;
/** Tyre sound family for each surface id. */
const TYRE_SURFACE: number[] = [];
TYRE_SURFACE[Surface.Asphalt] = TyreSurface.Paved;
TYRE_SURFACE[Surface.Curb] = TyreSurface.Paved;
TYRE_SURFACE[Surface.Wet] = TyreSurface.Paved;
TYRE_SURFACE[Surface.Gravel] = TyreSurface.Loose;
TYRE_SURFACE[Surface.Snow] = TyreSurface.Loose;
TYRE_SURFACE[Surface.Grass] = TyreSurface.Grass;
TYRE_SURFACE[Surface.ShallowWater] = TyreSurface.Water;
TYRE_SURFACE[Surface.DeepWater] = TyreSurface.Water;
TYRE_SURFACE[Surface.Ice] = TyreSurface.Ice;
TYRE_SURFACE[Surface.Oil] = TyreSurface.Ice;
/** Opponent engines heard at once (the nearest ones). */
const FAR_ENGINES = 3;
/** Opponents are heard out to this distance, metres. */
const FAR_RANGE = 45;
/** Visible height of a full-screen view, metres. Split screen zooms out a little. */
const VIEW_HEIGHT = 51.3;
/** The podium moves on to the results by itself after this many seconds. */
const PODIUM_SECONDS = 4.2;
/** Follow camera: how much more it shows than the classic view, and its tilt (degrees). */
const FOLLOW_ZOOM = 1.35;
const FOLLOW_TILT = 50;
/** Camera height option: low, normal, high. */
const CAM_HEIGHTS = [0.8, 1, 1.25];
/** "LAPS: 3", or on a short track "LAPS: 3 X3 = 9" (the laps actually raced). */
function lapsLabel(track: string, laps: number): string {
  const raced = raceLaps(track, laps);
  return raced === laps ? `LAPS: ${laps}` : `LAPS: ${laps} X${raced / laps} = ${raced}`;
}

const CAM_HEIGHT_NAMES = ['LOW', 'NORMAL', 'HIGH'];

/**
 * title: main menu; setup: single race settings; page: a sub-menu (options,
 * race settings...); online: connect/join; lobby: in a room; race: a race on screen.
 */
/** What the lobby shows behind it: the next track (if known here yet) and class. */
function lobbyKey(room: RoomInfo): string {
  return `${room.config.track}@${room.config.league}${trackDef(room.config.track) ? '' : '?'}`;
}

/** The room's tournament has been raced to the end. */
function tourOver(room: RoomInfo | null): boolean {
  return !!room && room.config.tour.length > 1 && room.tourIndex >= room.config.tour.length;
}

/** A saved track's row in My Tracks. */
function savedLabel(t: SavedTrack): string {
  return `${t.name}${t.source === 'shared' ? ' (LINK)' : t.source === 'published' ? ' (PUBLISHED)' : ''}`;
}

type Mode = 'title' | 'setup' | 'page' | 'editor' | 'online' | 'lobby' | 'race' | 'cup' | 'shop' | 'standings' | 'career' | 'seasonEnd' | 'controls' | 'help' | 'records' | 'rooms' | 'credits' | 'achievements' | 'paints';

export class App {
  readonly renderer: RetroRenderer;
  readonly scene = new THREE.Scene();
  readonly tuning: CarTuning;
  readonly input = new InputManager();
  readonly lookAhead = { value: 0.3 };
  readonly settings: RaceSettings;
  mode: Mode = 'title';
  session!: GameSession;
  /** Online play (connection, room, races). */
  readonly online: Online;
  view!: RaceView;
  track!: Track;
  mood: Mood = MOODS[0];
  fps = 0;
  /** Freeze the simulation (pause menu, debug, screenshots); rendering continues. */
  paused = false;
  /** Which car each viewport follows. */
  readonly viewCar = [0, 1];
  private readonly params: Params;
  private readonly nav: Nav;
  private readonly sun = new THREE.DirectionalLight('#fff0d4', 2.4);
  private readonly hemi = new THREE.HemisphereLight('#ffffff', '#000000', 1);
  private readonly sunRight = new THREE.Vector3();
  private readonly sunUp = new THREE.Vector3();
  private readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly audio = new AudioSystem();
  private readonly minimap = new Minimap();
  private trackGroup: THREE.Group | null = null;
  private debugView: THREE.Group | null = null;
  private nightLights: THREE.Object3D[] = [];
  private lampBulbs: THREE.MeshBasicMaterial | null = null;
  private lampPools: THREE.MeshBasicMaterial | null = null;
  private engines: EngineSound[] = [];
  private tyres: TyreSound[] = [];
  private readonly driveAudio = new DriveAudio();
  private farEngines: EngineSound[] = [];
  private crowd: Crowd | null = null;
  private rainSound: RainSound | null = null;
  /** Greyer light and lightning while it rains. */
  private readonly weatherLight = new WeatherLight();
  /** Airborne flag of each player car last tick (for the take-off whoosh). */
  private wasAirborne = [false, false];
  private tuningPanel: TuningPanel | null = null;
  /** Extra zoom for looking at the scenery (debug). */
  debugZoom = 1;
  /** Point the camera here instead of at the car (debug). */
  debugLook: { x: number; z: number } | null = null;
  /** Every pause menu item; the tuning one is shown in free practice only. */
  private pauseAll: MenuItem[] = [];
  private tuneItem: MenuItem | null = null;
  private readonly titleMenu: Menu;
  private readonly pauseMenu: Menu;
  private readonly onlineMenu: Menu;
  private readonly lobbyMenu: Menu;
  /** The public room list. */
  private readonly roomsMenu: Menu;
  private roomsPoll = 0;
  private readonly cupMenu: Menu;
  /** The shop being shown (mode 'shop'). */
  private shop: ShopScreen | null = null;
  /** Offline championship in progress, and whether the current race belongs to it. */
  private cup: Championship | null = null;
  /** Career in progress (its current season is `cup`). */
  private career: Career | null = null;
  private readonly careerMenu: Menu;
  /** Single race: track, laps, opponents... and start. */
  private readonly setupMenu: Menu;
  /** Sub-menus (options, the room's race settings...): a stack, BACK pops one. */
  private pages: { title: string; menu: Menu; hint?: string; build?: () => MenuItem[]; draw?: (ctx: CanvasRenderingContext2D, W: number, H: number, dt: number) => void; close?: () => void }[] = [];
  /** The screen the last page goes back to. */
  private pageReturn: Mode = 'title';
  /** The pages under the records, achievements or paint screen, to go back to. */
  private screenFrom: typeof this.pages | null = null;
  private helpPage = 0;
  private helpPages = 1;
  /** The pause menu's options page (null: the pause menu itself). */
  private pauseSub: Menu | null = null;
  private menuEvents: MenuEvents = {};
  /** Key and gamepad bindings (saved in the browser). */
  readonly controls = loadControls();
  private readonly controlsScreen: ControlsScreen;
  /** On-screen controls for phones and tablets. */
  readonly touch: TouchControls;
  private readonly textBridge: TextBridge;
  private readonly iosMenu?: IOSMenu;
  /** The touch BACK button (UI pixels), when shown. */
  private backRect: { x: number; y: number; w: number; h: number } | null = null;
  /** Elimination: the touch button to skip to the results once every local player is out. */
  private elimSkipRect: { x: number; y: number; w: number; h: number } | null = null;
  private readonly elimSfx = new ElimSfx();
  private readonly recordsScreen: RecordsScreen;
  /** A newer build on the server (offered on the title screen). */
  readonly update = new UpdateCheck();
  private updateOffered = false;
  private readonly localRecords = loadLocalRecords();
  /** Medals won (kept apart from the records). */
  private readonly medals = loadMedals();
  /** Banners that slide in at the top: medals won, achievements unlocked. */
  private readonly banners = new BannerQueue();
  /** What the player has unlocked (saved in the browser). */
  private readonly ach = new Achievements();
  private readonly achievementsScreen: AchievementsScreen;
  /** The paint shop, its stage, and the paint job in use (offline races). */
  private readonly paintShop: PaintShopScreen;
  private showroom: Showroom | null = null;
  private showroomBloom = 0;
  private paintId = 'stock';
  /** Debug tools were used in this race: it unlocks nothing. */
  private achSpoiled = false;
  /** The end-of-race summary has been sent for this race. */
  private achSummarySent = false;
  /** The same tick input every tick (no allocation). */
  private readonly achTick = { kind: 'tick', w: null, me: null, track: null } as unknown as Extract<AchInput, { kind: 'tick' }>;
  /** The player's inputs this race, for a verified lap record (stock single-player races). */
  private replay: ReplayRecorder | null = null;
  /** A new personal best lap this race that hasn't been sent yet. */
  private recordPending = false;
  /** The player's poses lap by lap (ghost of a new best lap). */
  private lapTape: LapTape | null = null;
  /** Time trial: the ghosts and the gap to them. */
  private timeTrial: TimeTrial | null = null;
  /** The driving school: lesson state while a lesson runs (null otherwise). */
  school: SchoolRun | null = null;
  private schoolSave: SchoolSave = loadSchool();
  private schoolStart = 0;
  private schoolDoneMenu!: Menu;
  private schoolDoneRows: MenuItem[] | null = null;
  private schoolPauseItems: MenuItem[] = [];
  /** What the player steers with now (for the wording of the lessons). */
  private schoolDevice: Device = 'keys';
  /** Time trial against this board entry (from RECORDS) instead of the world record. */
  private ttEntry: { entry: RecordEntry; rank: number } | null = null;
  /** Daily challenge: today's challenge, board and streak; the run being driven; the next session's. */
  private readonly dailyInfo = new DailyInfo();
  private dailyRun: DailyRun | null = null;
  private dailyNext: { run: DailyRun | null; mood: string } | null = null;
  /** The daily challenge's time of day is showing instead of the player's own. */
  private moodByDaily = false;
  /** What happened to the last lap sent to the boards (shown with the results). */
  private recordNote = '';
  /** A world-board record waits for the player to type a name. */
  private askName = false;
  private madeUpName = '';
  /** The race is on a player track: personal bests stay on this device. */
  private localOnly = false;
  /** The track editor (made when first opened). */
  private editor: TrackEditor | null = null;
  /** The current race is the editor's test drive: back to the editor after it. */
  private testDriving = false;
  /** Navigation that happened inside the editor is not for the menus (the Esc that closed it). */
  private swallowNav = false;
  private aiWorker: Worker | null = null;
  /** Tracks in a random online tournament. */
  private randomTracks = 3;
  /** The published track list: how it is sorted, the page shown, and its state. */
  private browseSort: TrackSort = 'top';
  private browse: TrackPage | null = null;
  private browseState: 'loading' | 'error' | 'ok' = 'loading';
  /** Published tracks whose race has been counted this visit. */
  private readonly playsCounted = new Set<string>();

  get trackEditor(): TrackEditor | null {
    return this.editor;
  }
  private nameMenu!: Menu;
  readonly music: Music;
  private songToast = 0;
  private cupRace = false;
  /** Follow camera heading per viewport. */
  private readonly camYaw = [0, 0];
  private readonly camTargets = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly camInit = [false, false];
  private readonly tagPos = new THREE.Vector3();
  private steam: SteamSource[] = [];
  /** Scenery that moves on the CPU each frame (tractor, balloon). */
  private sceneryAnimate: ((t: number) => void) | null = null;
  /** Building window materials, lit at night. */
  private windowMats: THREE.MeshToonMaterial[] = [];
  /** Camera shake strength 0..1 (decays). */
  private shake = 0;
  private readonly reducedMotion = IOS ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  /** Seconds of victory fireworks left. */
  private fireworks = 0;
  private acc = 0;
  private last = -1;
  private time = 0;
  private fpsTime = 0;
  private fpsFrames = 0;
  /** Graphics level in use (index into QUALITY_*), and what AUTO settled on. */
  private quality = 0;
  private autoQuality = 0;
  private readonly qualityWatch = { time: 0, frames: 0, grace: 4 };
  private flash = '';
  private flashTime = 0;
  private showTelemetry = false;
  private padIndex = -1;
  /** The podium scene between the race and the results table. */
  private podium: Podium | null = null;
  /** The podium has been shown for this race. */
  private podiumDone = false;
  private podiumBloom = 0;
  /** The slow-motion beat on wrecks (offline: slows the game; online and split: camera only). */
  readonly slowmo = new SlowMotion();
  /** Gamepad and phone vibration; each pad only feels its own player's car. */
  private readonly haptics = new Haptics({
    players: () => (this.mode === 'race' ? this.session.playerCars : []),
    pad: (p) => (this.session.playerCars.length === 2 ? p : p === 0 ? this.padIndex : -1),
    phone: () => this.touch.enabled,
  });
  private lastLights = 0;
  private firstRace = true;
  /** The "go to the pits" tip was shown this race. */
  private pitHinted = false;
  /** The catch-up pad tip was shown this race. */
  private boostHinted = false;

  /** Light the catch-up pads while one of the people here may use them (and say so once a race). */
  private updateBoostPads(): void {
    const w = this.world;
    let lit = false;
    if (this.mode === 'race' && w.race.phase === RacePhase.Racing && w.cars.length > 1) {
      const leader = leaderDistance(w.cars);
      lit = this.session.playerCars.some((i) => farBehind(this.session.track, w.cars[i], leader));
    }
    setBoostPadsLit(lit, this.time);
    if (lit && !this.boostHinted) {
      this.boostHinted = true;
      this.flashMessage('FAR BEHIND - DRIVE OVER THE GLOWING ARROWS FOR A BOOST!', 3);
    }
  }

  constructor(canvas: HTMLCanvasElement, params: Params) {
    this.params = params;
    this.renderer = new RetroRenderer(canvas, params.scale);
    this.renderer.crt = params.scanlines ? 1 : 0;
    this.tuning = cloneTuning(DEFAULT_TUNING);
    loadSavedTuning(this.tuning);
    this.settings = loadSettings();
    this.haptics.enabled = this.settings.vibration !== false;
    if (params.mood) this.settings.mood = params.mood;
    if (trackDef(params.track)) this.settings.track = params.track;
    // A shared track link (?t=): kept in My Tracks and opened there below.
    const shared = params.trackCode ? addFromCode(params.trackCode, 'shared') : null;
    if (shared && playable(shared.id)) this.settings.track = shared.id;
    if (!playable(this.settings.track)) this.settings.track = TRACK_LIST[0].id;
    if (params.laps) this.settings.laps = params.laps;
    if (params.p2) this.settings.players = 2;
    if (params.aiSet) this.settings.opponents = Math.min(8 - this.settings.players, params.ai);
    if (params.difficulty !== null) this.settings.difficulty = params.difficulty;
    this.nav = new Nav(this.input.keyboard, canvas);
    this.nav.toUi = (cx, cy) => {
      const rect = canvas.getBoundingClientRect();
      const sx = (cx - rect.left) * (this.renderer.deviceW / rect.width);
      const sy = (cy - rect.top) * (this.renderer.deviceH / rect.height);
      return [Math.floor(sx / this.renderer.uiScale), Math.floor(sy / this.renderer.uiScale)];
    };
    this.touch = new TouchControls(canvas, this.nav.toUi);
    this.renderer.setUiBoost(this.touch.enabled);
    this.touch.gasMode = MOBILE ? 'always' : this.settings.touchGas;
    this.touch.steerMode = MOBILE ? 'sides' : this.settings.touchSteer;
    this.input.touch = this.touch;
    this.input.touchCar = () => {
      const id = this.session?.playerCars[0];
      return id === undefined ? null : this.world.cars[id];
    };
    // A direction on the screen to a heading on the ground: the view is
    // squashed vertically by its tilt, and turned with the car in FOLLOW.
    this.input.touchHeading = (x, y) => {
      const cam = this.renderer.viewports[0].cam;
      const along = -y / Math.sin(cam.tilt);
      return (cam.follow ? cam.yaw : 0) + Math.atan2(x, along);
    };
    this.textBridge = new TextBridge(canvas);
    if (IOS) {
      this.iosMenu = new IOSMenu(this.nav, this.textBridge);
      canvas.setAttribute('aria-label', 'Megacars racing game');
    }
    this.textBridge.pick = (cx, cy) => {
      const menu = this.activeMenu;
      if (!menu || !this.touch.enabled) return null;
      const [x, y] = this.nav.toUi(cx, cy);
      const r = menu.hitRects.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h);
      const it = r && r.item >= 0 ? menu.items[r.item] : null;
      return it?.text && !it.disabled?.() ? it.text : null;
    };

    this.scene.add(this.hemi);
    const sun = this.sun;
    sun.castShadow = true;
    sun.shadow.mapSize.set(QUALITY_SHADOW[0], QUALITY_SHADOW[0]);
    const sc = sun.shadow.camera;
    sc.left = -SHADOW_HALF;
    sc.right = SHADOW_HALF;
    sc.top = SHADOW_HALF;
    sc.bottom = -SHADOW_HALF;
    sc.near = 1;
    sc.far = 500;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);

    const beep = () => playUi(this.audio, 'move');
    const change = () => playUi(this.audio, 'change');
    this.menuEvents = { onMove: beep, onChange: change };
    this.titleMenu = new Menu(this.buildTitleItems(), { onMove: beep, onChange: change });
    this.setupMenu = new Menu(this.buildSetupItems(), { onMove: beep, onChange: change });
    this.pauseMenu = new Menu([
      { label: () => 'RESUME', select: () => (this.paused = false) },
      {
        // Only offered in free practice (see pauseItems).
        label: () => (this.tuningPanel?.visible ? 'HIDE TUNING PANEL' : 'TUNE HANDLING'),
        select: () => {
          this.paused = false;
          void this.openTuning();
        },
      },
      {
        label: () => 'RESTART RACE',
        disabled: () => !(this.session instanceof RaceSession),
        select: () => this.restartRace(),
      },
      { label: () => 'SOUND & CAMERA', select: () => this.openPauseOptions() },
      {
        label: () => (this.netRace ? 'LEAVE ROOM' : this.testDriving ? 'BACK TO THE EDITOR' : 'QUIT TO MENU'),
        select: () => (this.netRace ? this.leaveRoom() : this.toTitle()),
      },
    ], { onMove: beep });
    this.nameMenu = new Menu([
      {
        label: () => `NAME: ${this.online.name}`,
        text: { get: () => this.online.name, set: (v: string) => (this.online.name = v), max: 12, allowed: /[A-Z0-9 ._-]/ },
        select: () => this.submitNamedRecord(true),
      },
      { label: () => 'SEND', select: () => this.submitNamedRecord(true) },
    ], { onMove: beep, onChange: change });
    this.online = new Online({
      race: (s) => this.startOnlineRace(s),
      room: (room) => {
        const inLobby = this.mode === 'lobby' || (this.mode === 'page' && this.pageReturn === 'lobby');
        if (room && (this.mode === 'online' || this.mode === 'rooms')) this.toLobby();
        else if (!room && inLobby) {
          this.pages = [];
          this.mode = 'online';
        } else if (room && inLobby && this.lobbyShows !== lobbyKey(room)) {
          // The host picked another track or class: show it behind the lobby (and build it now, not at the start).
          const onPage = this.mode === 'page';
          this.toLobby(false);
          if (onPage) this.mode = 'page';
        }
        // The tournament page lists the room's tracks: keep it current.
        if (room && this.mode === 'page' && this.pageReturn === 'lobby') this.refreshPage();
      },
      notice: (text) => this.flashMessage(text, 2.5),
    });
    this.onlineMenu = new Menu(this.buildOnlineItems(), { onMove: beep, onChange: change });
    this.lobbyMenu = new Menu(this.buildLobbyItems(), { onMove: beep, onChange: change });
    this.roomsMenu = new Menu([], { onMove: beep, onChange: change });
    this.cupMenu = new Menu([
      {
        label: () => {
          const c = loadCup();
          return c ? `CONTINUE  RACE ${c.race + 1} OF ${c.tracks.length}` : 'CONTINUE';
        },
        disabled: () => !loadCup(),
        select: () => {
          this.cup = loadCup();
          if (this.cup) this.openCupShop(0);
        },
      },
      {
        label: () => 'NEW CHAMPIONSHIP',
        select: () => {
          this.cup = newChampionship(this.settings);
          saveCup(this.cup);
          this.openCupShop(0);
        },
      },
      ...this.cupSettingItems(),
      { label: () => 'BACK', select: () => this.toTitle() },
    ], { onMove: beep, onChange: change });
    this.music = new Music(this.audio);
    this.music.mode = this.settings.musicMode as MusicMode;
    this.music.volume = this.settings.musicVolume / 10;
    this.audio.volume = (this.settings.soundVolume / 10) * 0.9;
    this.music.onSong = () => (this.songToast = 4);
    this.recordsScreen = new RecordsScreen(() => this.screenBack(), () => playUi(this.audio, 'move'));
    this.recordsScreen.onRace = (track, league, entry, rank) => {
      this.settings.track = track;
      this.settings.league = league;
      saveSettings(this.settings);
      this.startTimeTrial({ entry, rank });
    };
    this.achievementsScreen = new AchievementsScreen(this.ach, () => this.screenBack(), () => playUi(this.audio, 'move'));
    this.paintId = loadPaintChoice();
    if (!isUnlocked(paintById(this.paintId), this.paintUnlocks())) this.paintId = 'stock';
    setActivePaint(paintById(this.paintId));
    this.paintShop = new PaintShopScreen({
      unlockState: () => this.paintUnlocks(),
      achievementText: (id) => this.ach.rules.find((r) => r.id === id)?.desc ?? id,
      chosen: () => this.paintId,
      choose: (id) => {
        this.paintId = id;
        setActivePaint(paintById(id));
        savePaintChoice(id);
      },
      look: (p) => this.showroom?.setPaint(p.body ?? CAR_COLORS[0], p.body === null ? undefined : { accent: p.accent, pattern: p.pattern }),
      onBack: () => this.screenBack(),
      sound: (k) => playUi(this.audio, k),
    });
    this.ach.onUnlock = (r) => {
      this.banners.push({ title: `UNLOCKED: ${r.name}`, text: r.desc, color: '#9cff9c' });
      playUi(this.audio, 'buy');
    };
    this.controlsScreen = new ControlsScreen(this.controls, this.input.keyboard, { onMove: beep, onChange: change }, () => (this.mode = 'page'), (k) => playUi(this.audio, k));
    this.pauseAll = this.pauseMenu.items;
    this.tuneItem = this.pauseAll[1];
    this.schoolPauseItems = [
      this.pauseAll[0],
      { label: () => 'RESTART LESSON', select: () => { this.paused = false; this.school?.begin(this.school.index); } },
      { label: () => (this.school && this.school.index + 1 < this.school.lessons.length ? 'SKIP TO THE NEXT LESSON' : 'SKIP LESSON'), select: () => this.schoolSkip() },
      { label: () => 'LESSON LIST', select: () => { this.toTitle(); this.openSchool(); } },
      this.pauseAll[3],
      { label: () => 'QUIT TO MENU', select: () => this.toTitle() },
    ];
    this.schoolDoneMenu = new Menu([
      { label: () => (this.school && this.school.index + 1 < this.school.lessons.length ? 'NEXT LESSON' : 'BACK TO THE LESSON LIST'), select: () => this.schoolNext() },
      { label: () => 'REPEAT THIS LESSON', select: () => { this.paused = false; this.pauseSub = null; this.school?.begin(this.school.index); } },
      { label: () => 'LESSON LIST', select: () => { this.toTitle(); this.openSchool(); } },
      { label: () => 'QUIT TO MENU', select: () => this.toTitle() },
    ], { onMove: beep });
    this.careerMenu = new Menu([
      {
        label: () => {
          const c = this.career ?? loadCareer();
          if (c && isOver(c.cup)) return 'CONTINUE - FINAL STANDINGS';
          return c ? `CONTINUE - DIVISION ${c.division}, RACE ${c.cup.race + 1} OF ${c.cup.tracks.length}` : 'CONTINUE';
        },
        disabled: () => !(this.career ?? loadCareer()),
        select: () => {
          this.career = this.career ?? loadCareer();
          if (!this.career) return;
          this.cup = this.career.cup;
          // The last race is saved before the player confirms the final standings.
          if (isOver(this.cup)) this.showAttract('standings');
          else this.openCupShop(0);
        },
      },
      {
        label: () => ((this.career ?? loadCareer()) ? 'NEW CAREER (DELETES THE OLD ONE)' : 'NEW CAREER'),
        select: () => {
          this.career = newCareer();
          this.cup = this.career.cup;
          saveCareer(this.career);
          this.openCupShop(0);
        },
      },
      { label: () => 'BACK', select: () => this.toTitle() },
    ], { onMove: beep });

    this.setMood(moodById(this.settings.mood));
    if (params.room) {
      this.toTitle();
      this.mode = 'online';
      this.online.code = params.room;
      this.online.join(params.room);
    } else if (params.mode === 'quick') this.startRace(this.settings);
    else if (params.mode === 'practice') this.startRace({ ...this.settings, practice: true, opponents: params.aiSet ? params.ai : 0 });
    else this.toTitle();
    // Somebody who has never played here is asked once about the driving school.
    if (FIRST_VISIT && !this.schoolSave.asked && this.mode === 'title' && !params.trackCode) this.askSchool();
    if (params.trackCode && this.mode === 'title') {
      if (shared) {
        this.openMyTracks();
        this.openSavedTrack(shared);
        this.flashMessage('TRACK ADDED TO MY TRACKS', 3);
      } else this.flashMessage('THAT TRACK LINK IS BROKEN', 3);
      // A reload shouldn't add it again.
      try {
        const url = new URL(location.href);
        url.searchParams.delete('t');
        history.replaceState(null, '', url.toString());
      } catch {
        // Fine as it is.
      }
    }
    if (params.debug) {
      this.showTelemetry = true;
      if (this.debugView) this.debugView.visible = true;
      void this.openTuning(true);
    }
    try {
      const saved = localStorage.getItem(AUTO_QUALITY_KEY);
      // Phones start one step down; AUTO goes lower if needed.
      this.autoQuality = saved === null ? (this.touch.enabled ? 1 : 0) : Math.max(0, Math.min(2, Number(saved) || 0));
    } catch {
      // No storage: start high.
    }
    this.applyQuality();
    this.update.start();
    installDebugApi(this);

    const unlock = () => {
      if (this.params.mute) return;
      this.audio.unlock();
      if (!this.crowd && this.audio.ctx) {
        this.engines = [new EngineSound(this.audio), new EngineSound(this.audio)];
        this.engines.forEach((e, p) => (e.onBackfire = (k) => playBackfire(this.audio, k, this.playerPan(p))));
        this.tyres = [new TyreSound(this.audio), new TyreSound(this.audio)];
        this.farEngines = Array.from({ length: FAR_ENGINES }, () => new EngineSound(this.audio, true));
        this.crowd = new Crowd(this.audio);
        this.music.play(this.musicScene(), true);
      }
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    // Phones only count a finished tap as a gesture (audio, fullscreen).
    window.addEventListener('pointerup', (e) => {
      unlock();
      if (!IOS && e.pointerType === 'touch') this.goFullscreen();
    });
    window.addEventListener('touchend', unlock);
    // Leaving the page (another app, the tab closed, the phone locked): pause
    // an offline race and silence everything. Back again: the pause menu
    // waits for RESUME; sound comes back now, or on the first tap (iPhone).
    const away = () => {
      if (this.mode === 'race' && !this.paused && !this.showingResults && !this.netRace) {
        this.touch.setVisible(false);
        this.haptics.stop();
        this.paused = true;
        this.pauseMenu.index = 0;
      }
      void this.audio.ctx?.suspend().catch(() => {});
    };
    const resumeAudio = () => {
      if (!document.hidden && !this.params.mute) void this.audio.ctx?.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => document.hidden ? away() : resumeAudio());
    window.addEventListener('pagehide', away);
    if (IOS) {
      window.addEventListener('megacars-pause', away);
      window.addEventListener('megacars-active', resumeAudio);
      window.addEventListener('megacars-back', () => {
        if (this.textBridge.open) this.textBridge.close();
        else {
          // The editor listens for Escape directly, outside the menu loop.
          for (const type of ['keydown', 'keyup']) {
            window.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape' }));
          }
        }
      });
    }
    // Drop module files anywhere to add them to the shuffle list.
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      unlock();
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      void this.music.addFiles(files).then((n) => {
        if (n === 0) {
          this.flashMessage('ONLY MOD/XM/S3M/IT FILES', 2.5);
          return;
        }
        this.flashMessage(`ADDED ${n} SONG${n > 1 ? 'S' : ''} - SHUFFLE ON`, 2.5);
        this.settings.musicMode = 1;
        saveSettings(this.settings);
        this.music.setMode(1);
        this.music.next();
      });
    });
    canvas.focus();
  }

  // ---------------------------------------------------------------- menus

  private buildTitleItems() {
    const update = this.update.available
      ? [{
        label: () => (this.update.version && this.update.version !== VERSION ? `NEW VERSION ${this.update.version} - UPDATE NOW` : 'GAME UPDATED - LOAD THE NEW VERSION'),
        select: () => this.update.apply(),
      }]
      : [];
    return [
      ...update,
      // Kept short enough to fit a phone without scrolling: records live under
      // TIME TRIAL, achievements and paints share a page.
      { label: () => 'SINGLE RACE', select: () => this.toSetup() },
      { label: () => 'CHAMPIONSHIP', select: () => { this.career = null; this.mode = 'cup'; this.cupMenu.index = loadCup() ? 0 : 1; } },
      { label: () => 'CAREER', select: () => this.toCareer() },
      { label: () => 'PLAY ONLINE', select: () => this.toOnline() },
      { label: () => dailyMenuLabel(this.dailyInfo), select: () => this.openDaily() },
      { label: () => 'TIME TRIAL & RECORDS', select: () => this.openTimeTrial() },
      { label: () => 'TRACK EDITOR', select: () => this.openMyTracks() },
      { label: () => 'PAINT & ACHIEVEMENTS', select: () => this.openGarage() },
      { label: () => 'OPTIONS', select: () => this.openOptions() },
      { label: () => 'DRIVING SCHOOL', select: () => this.openSchool() },
      { label: () => 'HOW TO PLAY', select: () => (this.mode = 'help') },
    ];
  }

  /** Single race: the race settings with a start button (the track shows behind). */
  private buildSetupItems(): MenuItem[] {
    const s = this.settings;
    const changed = () => saveSettings(s);
    return [
      {
        label: () => `TRACK: ${trackName(s.track).toUpperCase()}`,
        change: (d: number) => {
          // The game's tracks, then the player's own.
          const ids = [...TRACK_LIST.map((t) => t.id), ...myTracks().map((t) => t.id).filter(playable)];
          s.track = ids[cycle(Math.max(0, ids.indexOf(s.track)), ids.length, d)];
          changed();
          this.showAttract('setup');
        },
      },
      { label: () => elimLapsLabel(s.mode, s.track) ?? lapsLabel(s.track, s.laps), change: (d: number) => { s.laps = 1 + cycle(s.laps - 1, 9, d); changed(); } },
      {
        label: () => `OPPONENTS: ${s.opponents}`,
        change: (d: number) => { s.opponents = cycle(s.opponents, 9 - s.players, d); changed(); },
      },
      { label: () => `DIFFICULTY: ${DIFFICULTIES[s.difficulty]}`, change: (d: number) => { s.difficulty = cycle(s.difficulty, 3, d); changed(); } },
      { label: () => `WEAPONS: ${s.weapons ? 'ON' : 'OFF'}`, change: () => { s.weapons = !s.weapons; changed(); } },
      { label: () => `LEAGUE: ${LEAGUE_NAMES[s.league]}`, change: (d: number) => { s.league = LEAGUES[cycle(LEAGUES.indexOf(s.league), LEAGUES.length, d)]; changed(); } },
      weatherSettingItem(s, changed),
      raceModeItem(s, changed),
      {
        label: () => (s.players === 1 ? 'PLAYERS: 1' : 'PLAYERS: 2 SPLIT SCREEN'),
        change: () => {
          s.players = s.players === 1 ? 2 : 1;
          s.opponents = Math.min(s.opponents, 8 - s.players);
          changed();
        },
      },
      { label: () => 'START RACE', select: () => this.startRace(s) },
      { label: () => 'FREE PRACTICE', select: () => this.startRace({ ...s, practice: true, players: 1, opponents: 0 }) },
      { label: () => 'BACK', select: () => this.toTitle() },
    ];
  }

  // --------------------------------------------------------- driving school

  /** DRIVING SCHOOL: the lessons, with the next one under the cursor. */
  private openSchool(): void {
    const lessons = this.schoolLessons();
    this.openPage('DRIVING SCHOOL', () => lessons.map((l, i) => ({
      label: () => `${i + 1}. ${l.name}${l.id in this.schoolSave.done ? '  - DONE' : l.id in this.schoolSave.skipped ? '  - SKIPPED' : ''}`,
      select: () => this.startSchool(i),
    })), 'SHORT LESSONS, ALONE ON A PRACTICE CIRCUIT - ANY ORDER');
    const page = this.pages[this.pages.length - 1];
    page.menu.index = nextLesson(this.schoolSave, lessons.map((l) => l.id));
  }

  private schoolLessons() {
    return makeLessons(getTrack(SCHOOL).length);
  }

  /** The first-time question: start the school or not (asked once, whatever the answer). */
  private askSchool(): void {
    this.schoolSave.asked = true;
    saveSchool(this.schoolSave);
    this.openPage('NEW HERE?', [
      { label: () => 'START THE DRIVING SCHOOL', select: () => { this.pages = []; this.startSchool(0); } },
      { label: () => 'NO THANKS', select: () => this.closePage() },
    ], 'LEARN TO DRIFT IN FIVE SHORT LESSONS - IT STAYS UNDER DRIVING SCHOOL');
    // The page adds a BACK row; "no thanks" is enough.
    const page = this.pages[this.pages.length - 1];
    page.menu.items = page.menu.items.slice(0, -1);
  }

  /** Alone on the school circuit, starting at this lesson. */
  startSchool(lesson: number): void {
    registerTrack(SCHOOL);
    this.schoolStart = lesson;
    this.startRace({ ...this.settings, track: SCHOOL_ID, practice: true, weapons: false, players: 1, opponents: 0, league: 'standard', school: true });
  }

  private schoolHost(): SchoolHost {
    const rs = this.session as RaceSession;
    const car = rs.playerCars[0];
    return {
      world: rs.world,
      track: rs.track,
      carId: car,
      input: () => rs.inputs[car],
      labels: () => makeLabels(this.schoolDevice, this.controls, { gasMode: this.touch.gasMode, steerMode: this.touch.steerMode }),
      teleported: () => {
        this.view.snap(car);
        this.camInit[0] = false;
      },
      passed: (i) => this.schoolPassed(i),
      over: () => this.schoolOver(),
      sound: (k) => playUi(this.audio, k === 'win' ? 'buy' : 'deny'),
    };
  }

  /** A lesson was passed: remember it, and the achievement when all five are. */
  private schoolPassed(i: number): void {
    const school = this.school;
    if (!school) return;
    const id = school.lessons[i].id;
    this.schoolSave.done[id] = Date.now();
    delete this.schoolSave.skipped[id];
    saveSchool(this.schoolSave);
    if (allDone(this.schoolSave, school.lessons.map((l) => l.id))) this.ach.feed({ kind: 'school' });
  }

  /** The lesson is over (passed or skipped): the pause menu offers what next. */
  private schoolOver(): void {
    this.paused = true;
    this.haptics.stop();
    this.pauseSub = this.schoolDoneMenu;
    this.schoolDoneMenu.index = 0;
    // After the last lesson the first row already goes to the list.
    const rows = this.schoolDoneRows ??= this.schoolDoneMenu.items;
    const last = !!this.school && this.school.index + 1 >= this.school.lessons.length;
    this.schoolDoneMenu.items = last ? rows.filter((_, i) => i !== 2) : rows;
  }

  /** Give up on this lesson (it stays open in the list) and go to the next. */
  private schoolSkip(): void {
    const school = this.school;
    if (!school) return;
    const id = school.lesson.id;
    if (!(id in this.schoolSave.done)) this.schoolSave.skipped[id] = Date.now();
    saveSchool(this.schoolSave);
    this.schoolNext();
  }

  /** The next lesson, or the list after the last one. */
  private schoolNext(): void {
    const school = this.school;
    if (!school) return;
    if (school.index + 1 < school.lessons.length) this.startSchool(school.index + 1);
    else {
      this.toTitle();
      this.openSchool();
    }
  }

  /** TIME TRIAL: track, league and ghost, then alone on the track. */
  private openTimeTrial(): void {
    const s = this.settings;
    this.openPage('TIME TRIAL', timeTrialItems({
      settings: s,
      tracks: () => [...TRACK_LIST.map((t) => t.id), ...myTracks().map((t) => t.id).filter(playable)],
      trackName,
      leagues: LEAGUES,
      leagueName: (l) => LEAGUE_NAMES[l],
      local: isCustomId,
      best: () => this.localRecords[boardKey(s.track, s.league)]?.lap ?? 0,
      changed: (track) => {
        saveSettings(s);
        if (track) this.showAttract('page');
      },
      start: () => this.startTimeTrial(),
    }).concat({ label: () => 'RECORDS - WORLD BOARDS', select: () => this.openRecords() }), 'ALONE, NO WEAPONS, STOCK CAR, ENDLESS LAPS - BEAT THE GHOST');
    // Returning players mostly just start: put the cursor there.
    this.pages[this.pages.length - 1].menu.index = 3;
  }

  /** The world record boards of the chosen track (from the time trial page). */
  private openRecords(): void {
    this.screenFrom = this.pages;
    this.online.commitName();
    this.mode = 'records';
    this.recordsScreen.me = cleanName(this.online.name);
    this.recordsScreen.open(this.settings.track, this.settings.league);
  }

  /** Paint shop and achievements, which unlock the paints. */
  private openGarage(): void {
    this.openPage('PAINT & ACHIEVEMENTS', [
      { label: () => 'PAINT SHOP', select: () => { this.screenFrom = this.pages; this.openPaints(); } },
      {
        label: () => `ACHIEVEMENTS ${this.ach.total.done}/${this.ach.total.all}`,
        select: () => {
          this.screenFrom = this.pages;
          this.mode = 'achievements';
          this.achievementsScreen.open();
        },
      },
    ], 'ACHIEVEMENTS AND MEDALS UNLOCK NEW PAINTS');
  }

  /** Back from records, achievements or the paint shop: to the page it came from. */
  private screenBack(): void {
    const pages = this.screenFrom;
    this.screenFrom = null;
    if (!pages?.length) return this.toTitle();
    this.showAttract('page');
    this.pages = pages;
    this.pageReturn = 'title';
  }

  /** Time trial on the chosen track and league (against a board entry, if given). */
  private startTimeTrial(vs: { entry: RecordEntry; rank: number } | null = null): void {
    this.ttEntry = vs;
    this.startRace({ ...this.settings, practice: true, timeTrial: true, weapons: false, players: 1, opponents: 0 });
  }

  /** DAILY CHALLENGE: today's track, league and time of day, the board, your streak. */
  private openDaily(): void {
    if (this.mode === 'race') {
      // Back from a run: the page shows how it went.
      this.mode = 'title';
      this.flashTime = 0;
    }
    const info = this.dailyInfo;
    const show = () => {
      const ch = info.challenge();
      this.dailyNext = { run: null, mood: ch.mood };
      this.showAttract('page', { track: ch.track, league: ch.league });
    };
    this.openPage('DAILY CHALLENGE', [
      { label: () => (info.myBest() ? 'START - BEAT YOUR BEST' : 'START'), select: () => this.startDaily() },
      {
        label: () => `NAME: ${this.online.name}`,
        text: { get: () => this.online.name, set: (v: string) => (this.online.name = v), max: 12, allowed: /[A-Z0-9 ._-]/ },
        select: () => this.online.commitName(),
      },
    ]);
    const page = this.pages[this.pages.length - 1];
    page.draw = (ctx, W, H, dt) => drawDaily(ctx, W, H, dt, info, cleanName(this.online.name), page.menu, this.time, this.touch.enabled);
    page.close = () => {
      this.online.commitName();
      this.showAttract('title');
    };
    show();
    const track = info.challenge().track;
    void info.refresh().then(() => {
      // The server's day may differ from this clock's.
      if (this.pages[this.pages.length - 1] === page && info.challenge().track !== track) show();
    });
  }

  /** Today's challenge: a time trial on its track, league and time of day. */
  private startDaily(): void {
    this.online.commitName();
    const run = new DailyRun(this.dailyInfo, () => cleanName(this.online.name));
    run.onNote = (text) => this.flashMessage(text, 3.5);
    // The check that put it on the day board also took it to the world board.
    run.onWorld = () => (this.recordPending = false);
    const ch = run.challenge;
    this.dailyNext = { run, mood: ch.mood };
    this.ttEntry = null;
    this.startRace({ ...this.settings, track: ch.track, league: ch.league, practice: true, timeTrial: true, weapons: false, players: 1, opponents: 0 });
  }

  /** The daily challenge's time of day while its page or run shows, the player's own otherwise. */
  private dailyMood(mood: string | null): void {
    if (mood) {
      this.moodByDaily = true;
      if (mood !== this.mood.id) this.setMood(moodById(mood));
    } else if (this.moodByDaily) {
      this.moodByDaily = false;
      this.setMood(moodById(this.settings.mood));
    }
  }

  /** A clean lap in the daily challenge: your best of the day goes to its board at once. */
  private dailyLap(ticks: number): boolean {
    const run = this.dailyRun;
    const s = this.session;
    if (!run || !(s instanceof RaceSession) || !run.lap(ticks)) return false;
    const rec = this.replay;
    const stock = JSON.stringify(leagueTuning(DEFAULT_TUNING, s.spec.league));
    if (!rec || rec.spoiled || s.tunings.some((t) => JSON.stringify(t) !== stock)) return true;
    const name = () => cleanName(this.online.name);
    run.send(() => ({ v: PROTOCOL_VERSION, name: name(), day: run.day, spec: s.spec, replay: rec.encode() }));
    return true;
  }

  private toSetup(): void {
    this.showAttract('setup');
    this.setupMenu.index = 9;
  }

  /** New championships: laps, difficulty, weapons and class (shared with the single race). */
  private cupSettingItems(): MenuItem[] {
    const s = this.settings;
    const changed = () => saveSettings(s);
    return [
      { label: () => `LAPS: ${s.laps}`, change: (d: number) => { s.laps = 1 + cycle(s.laps - 1, 9, d); changed(); } },
      { label: () => `DIFFICULTY: ${DIFFICULTIES[s.difficulty]}`, change: (d: number) => { s.difficulty = cycle(s.difficulty, 3, d); changed(); } },
      { label: () => `WEAPONS: ${s.weapons ? 'ON' : 'OFF'}`, change: () => { s.weapons = !s.weapons; changed(); } },
      { label: () => `LEAGUE: ${LEAGUE_NAMES[s.league]}`, change: (d: number) => { s.league = LEAGUES[cycle(LEAGUES.indexOf(s.league), LEAGUES.length, d)]; changed(); } },
    ];
  }

  // ---------------------------------------------------------------- pages

  /** Open a sub-menu over the current screen (a BACK row is added). */
  private openPage(title: string, items: MenuItem[] | (() => MenuItem[]), hint?: string): void {
    if (this.mode !== 'page') {
      this.pageReturn = this.mode;
      this.pages = [];
    }
    const build = typeof items === 'function' ? items : undefined;
    this.pages.push({ title, menu: new Menu(this.pageItems(build ? build() : (items as MenuItem[])), this.menuEvents), hint, build });
    this.mode = 'page';
  }

  private pageItems(items: MenuItem[]): MenuItem[] {
    return [...items, { label: () => 'BACK', select: () => this.closePage() }];
  }

  /** Back one page; from the first one, back to the screen it opened over. */
  private closePage(): void {
    this.pages.pop()?.close?.();
    if (!this.pages.length) this.mode = this.pageReturn;
    else this.refreshPage();
  }

  /** Rebuild the top page's rows (a page made from a list that changed), if it is `title` (or any). */
  private refreshPage(title?: string): void {
    const page = this.pages[this.pages.length - 1];
    if (page?.build && (title === undefined || page.title === title)) page.menu.items = this.pageItems(page.build());
  }

  // --------------------------------------------------------- track editor

  /** My Tracks: start a new one, or pick a saved one (its own page). */
  private openMyTracks(): void {
    this.openPage('MY TRACKS', () => [
      { label: () => 'NEW TRACK', select: () => this.openEditor(null, null) },
      { label: () => 'NEW FROM A GAME TRACK', select: () => this.openTemplates() },
      { label: () => 'PUBLISHED TRACKS', select: () => this.openBrowse() },
      ...myTracks().map((t) => ({ label: () => savedLabel(t), select: () => this.openSavedTrack(t) })),
    ], 'KEPT IN THIS BROWSER - SHARE A LINK TO SEND ONE');
  }

  /** The published tracks: everybody's, best liked (or newest, most raced) first. */
  private openBrowse(): void {
    this.openPage('PUBLISHED TRACKS', () => this.browseItems(), 'ENTER OPENS A TRACK   ←→ SORTS   ESC BACK');
    this.loadBrowse(0);
  }

  private loadBrowse(page: number): void {
    this.browseState = 'loading';
    this.refreshPage('PUBLISHED TRACKS');
    void listTracks(this.browseSort, page).then((r) => {
      this.browse = r.ok ? r : null;
      this.browseState = r.ok ? 'ok' : 'error';
      this.refreshPage('PUBLISHED TRACKS');
    });
  }

  private browseItems(): MenuItem[] {
    const sorts: TrackSort[] = ['top', 'new', 'played'];
    const names: Record<TrackSort, string> = { top: 'MOST LIKED', new: 'NEWEST', played: 'MOST RACED' };
    const sort = (d: number) => {
      this.browseSort = sorts[cycle(sorts.indexOf(this.browseSort), sorts.length, d)];
      this.loadBrowse(0);
    };
    const items: MenuItem[] = [{ label: () => `SORT: ${names[this.browseSort]}`, change: sort, select: () => sort(1) }];
    const b = this.browse;
    if (this.browseState === 'loading') items.push({ label: () => 'LOADING...', disabled: () => true });
    else if (this.browseState === 'error' || !b) items.push({ label: () => 'CANNOT REACH THE SERVER - TRY AGAIN', select: () => this.loadBrowse(0) });
    else if (!b.tracks.length) items.push({ label: () => 'NONE YET - PUBLISH ONE FROM THE EDITOR', disabled: () => true });
    else {
      for (const t of b.tracks) {
        items.push({ label: () => `${t.name} - ${t.author}   ${t.likes} LIKE${t.likes === 1 ? '' : 'S'}`, select: () => this.openPublished(t) });
      }
      if (b.pages > 1) items.push({ label: () => `MORE (PAGE ${b.page + 1} OF ${b.pages})`, select: () => this.loadBrowse((b.page + 1) % b.pages) });
    }
    return items;
  }

  /** One published track: race it, like it, keep it, or start a track of your own from it. */
  private openPublished(t: PublishedTrack): void {
    const def = decodeTrack(t.code);
    if (!def) return;
    registerTrack(def);
    const ok = playable(def.id);
    const race = (practice: boolean) => {
      this.settings.track = def.id;
      saveSettings(this.settings);
      if (practice) this.startRace({ ...this.settings, practice: true, players: 1, opponents: 0 });
      else this.toSetup();
    };
    const saved = () => myTracks().some((m) => m.id === def.id);
    this.openPage(t.name, [
      { label: () => 'RACE', select: () => race(false), disabled: () => !ok },
      { label: () => 'FREE PRACTICE', select: () => race(true), disabled: () => !ok },
      {
        label: () => (liked(t.id) ? `LIKED (${t.likes})` : `LIKE (${t.likes})`),
        disabled: () => liked(t.id),
        select: () => void likeTrack(t.id).then((r) => {
          if (r.ok) t.likes = r.likes;
          else if (r.error !== 'already liked') this.flashMessage(r.error === 'offline' ? 'CANNOT REACH THE SERVER' : 'COULD NOT LIKE IT', 2);
        }),
      },
      {
        label: () => (saved() ? 'SAVED IN MY TRACKS' : 'SAVE TO MY TRACKS'),
        disabled: saved,
        select: () => {
          addFromCode(t.code, 'published', t.id);
          this.flashMessage('SAVED IN MY TRACKS', 2);
        },
      },
      { label: () => 'OPEN A COPY IN THE EDITOR', select: () => this.openEditor(def, null) },
    ], `BY ${t.author} - ${(t.length / 1000).toFixed(2)} KM - ${t.theme.toUpperCase()} - RACED ${t.plays} TIME${t.plays === 1 ? '' : 'S'}`);
    if (ok) this.showAttract('page', { track: def.id });
  }

  /** Editor: publish the track for everybody (the server checks it, AI test included). */
  private publish(def: TrackDef): void {
    const ed = this.editor;
    if (!ed) return;
    if (!ed.ok) return ed.flash('FIX THE MARKED PROBLEMS FIRST');
    if (!window.confirm(`Publish "${def.name}" for everybody to see and race, by ${this.online.name}?`)) return;
    ed.flash('PUBLISHING - THE SERVER TEST DRIVES IT FIRST...');
    void publishTrack(encodeTrack(def), this.online.name).then((r) => {
      if (r.ok) {
        ed.flash(r.existed ? 'IT IS ALREADY PUBLISHED' : 'PUBLISHED - FIND IT UNDER PUBLISHED TRACKS');
        if (!r.existed && !this.params.debug) this.ach.feed({ kind: 'publish' });
      }
      else ed.flash(r.error === 'offline' ? 'CANNOT REACH THE SERVER' : `NOT PUBLISHED: ${(r.error ?? '').toUpperCase()}`);
    });
  }

  /** A copy of a game track to start from (not the ones with bridges). */
  private openTemplates(): void {
    this.openPage('START FROM', TRACK_LIST.filter((d) => !d.bridges?.length).map((d) => ({
      label: () => d.name.toUpperCase(),
      select: () => this.openEditor({ ...d, name: `${d.name} II` }, null),
    })));
  }

  private openSavedTrack(t: SavedTrack): void {
    const race = (practice: boolean) => {
      this.settings.track = t.id;
      saveSettings(this.settings);
      if (practice) this.startRace({ ...this.settings, practice: true, players: 1, opponents: 0 });
      else this.toSetup();
    };
    this.openPage(t.name, [
      { label: () => 'EDIT', select: () => this.openEditor(savedDef(t), t.slot) },
      { label: () => 'RACE', select: () => race(false), disabled: () => !playable(t.id) },
      { label: () => 'FREE PRACTICE', select: () => race(true), disabled: () => !playable(t.id) },
      { label: () => 'COPY SHARE LINK', select: () => this.copyTrackLink(t.code) },
      {
        label: () => 'DUPLICATE',
        select: () => {
          const def = savedDef(t);
          if (def) saveTrack({ ...def, name: `${def.name.slice(0, 20)} 2` }, null);
          this.closePage();
        },
      },
      {
        label: () => 'DELETE',
        select: () => this.openPage(`DELETE ${t.name}?`, [{
          label: () => 'YES, DELETE IT',
          select: () => {
            deleteTrack(t.slot);
            if (this.settings.track === t.id) this.settings.track = TRACK_LIST[0].id;
            saveSettings(this.settings);
            this.pages.pop();
            this.closePage();
          },
        }]),
      },
    ], playable(t.id) ? `${t.source === 'shared' ? 'FROM A LINK - ' : t.source === 'published' ? 'FROM THE PUBLISHED LIST - ' : ''}ENTER SELECT   ESC BACK` : 'NOT FINISHED - EDIT IT TO FIX THE MARKED PROBLEMS');
    // The track races behind its page.
    if (playable(t.id)) this.showAttract('page', { track: t.id });
  }

  private copyTrackLink(code: string): void {
    const link = `${shareOrigin()}/?t=${code}`;
    const done = (ok: boolean) => {
      if (this.mode === 'editor') this.editor?.flash(ok ? 'LINK COPIED - ANYONE WITH IT CAN DRIVE THE TRACK' : 'COULD NOT COPY THE LINK');
      else this.flashMessage(ok ? 'TRACK LINK COPIED' : 'COULD NOT COPY THE LINK', 2.5);
      if (!ok) window.prompt('Copy the track link', link);
    };
    copyLink(link).then(() => done(true), () => done(false));
  }

  private openEditor(def: TrackDef | null, slot: string | null): void {
    this.iosMenu?.clear();
    this.editor ??= new TrackEditor(this.editorHost());
    this.paused = false;
    this.pauseSub = null;
    this.tuningPanel?.hide();
    this.touch.setVisible(false);
    this.mode = 'editor';
    this.editor.open(def, slot);
  }

  /** Back from a test drive. */
  private backToEditor(): void {
    this.iosMenu?.clear();
    this.testDriving = false;
    this.paused = false;
    this.pauseSub = null;
    this.tuningPanel?.hide();
    this.touch.setVisible(false);
    this.mode = 'editor';
    this.editor?.resume();
  }

  private editorHost(): EditorHost {
    return {
      testDrive: (def) => {
        this.testDriving = true;
        this.startRace({ ...this.settings, track: def.id, practice: true, players: 1, opponents: 0 });
        this.flashMessage('TEST DRIVE - PAUSE TO GO BACK TO THE EDITOR', 3);
      },
      save: (def, slot) => saveTrack(def, slot).slot,
      share: (def) => this.copyTrackLink(encodeTrack(def)),
      publish: (def) => this.publish(def),
      aiTest: (def) => this.runAiTest(encodeTrack(def)),
      exit: () => {
        this.swallowNav = true;
        const ed = this.editor!;
        // The track just made races behind My Tracks (when it can).
        const id = canonicalDef(ed.def).id;
        this.showAttract('title', ed.ok && playable(id) ? { track: id } : {});
        this.openMyTracks();
      },
      sound: (kind) => playUi(this.audio, kind),
    };
  }

  /** Eight AI cars race the track in a worker; resolves with the verdict. */
  private runAiTest(code: string): Promise<string> {
    this.aiWorker ??= new Worker(new URL('./editor/aiWorker.ts', import.meta.url), { type: 'module' });
    const w = this.aiWorker;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        w.terminate();
        this.aiWorker = null;
        reject(new Error('timeout'));
      }, 60_000);
      w.onmessage = (e: MessageEvent<{ text: string }>) => {
        clearTimeout(timer);
        resolve(e.data.text);
      };
      w.onerror = () => {
        clearTimeout(timer);
        reject(new Error('worker'));
      };
      w.postMessage({ code });
    });
  }

  private openOptions(): void {
    this.openPage('OPTIONS', [
      { label: () => 'SOUND & MUSIC', select: () => this.openPage('SOUND & MUSIC', this.soundItems(), 'TIP: DRAG YOUR OWN .MOD / .XM FILES ONTO THE GAME TO ADD THEM - THEY STAY ON YOUR COMPUTER') },
      { label: () => 'GRAPHICS & CAMERA', select: () => this.openPage('GRAPHICS & CAMERA', this.displayItems(), 'M TIME OF DAY   3 CRT   4 COLOURS') },
      { label: () => 'CONTROLS', select: () => this.openPage('CONTROLS', this.controlItems()) },
      { label: () => 'PLAYER', select: () => this.openPage('PLAYER', this.playerItems(), 'YOUR NAME IN ONLINE ROOMS AND ON THE RECORD BOARDS') },
      { label: () => 'GAME FEEL', select: () => this.openPage('GAME FEEL', feelItems(this.settings, () => saveSettings(this.settings), (on) => this.setVibration(on)), 'RUMBLE ON PADS AND PHONES - A SLOW BEAT ON WRECKS') },
    ]);
  }

  private setVibration(on: boolean): void {
    this.haptics.enabled = on;
    if (on) this.haptics.play(0, PULSE.go);
    else this.haptics.stop();
  }

  /** The pause menu's own page: sound and camera without leaving the race. */
  private openPauseOptions(): void {
    const items: MenuItem[] = [...this.soundItems().slice(0, 4), ...this.displayItems().slice(0, 2)];
    if (this.touch.enabled && !MOBILE) items.push(this.touchSteerItem());
    items.push({ label: () => 'BACK', select: () => (this.pauseSub = null) });
    this.pauseSub = new Menu(items, this.menuEvents);
  }

  private buildOnlineItems() {
    const o = () => this.online;
    const joinable = () => o().code.length === 4;
    return [
      {
        label: () => `NAME: ${o().name}`,
        text: { get: () => o().name, set: (v: string) => (o().name = v), max: 12, allowed: /[A-Z0-9 ._-]/ },
        select: () => o().commitName(),
      },
      { label: () => 'QUICK MATCH', select: () => { o().commitName(); o().quick(); } },
      { label: () => 'PUBLIC ROOMS', select: () => this.toRooms() },
      { label: () => 'CREATE PUBLIC ROOM', select: () => { o().commitName(); o().create(true); } },
      { label: () => 'CREATE PRIVATE ROOM', select: () => { o().commitName(); o().create(false); } },
      {
        label: () => `JOIN ROOM: ${o().code || '----'}`,
        text: { get: () => o().code, set: (v: string) => (o().code = v), max: 4, allowed: /[A-Z]/ },
        select: () => {
          if (!joinable()) {
            this.flashMessage('TYPE THE 4-LETTER ROOM CODE');
            return;
          }
          o().commitName();
          o().join(o().code);
        },
      },
      { label: () => 'BACK', select: () => this.toTitle() },
    ];
  }

  private buildLobbyItems() {
    const o = () => this.online;
    const notHost = () => !o().isHost;
    const busy = () => o().room?.state === 'race';
    const everyoneReady = () => !!o().room?.players.every((p) => p.ready || !p.connected || p.id === o().room?.hostId);
    const pub = () => !!o().room?.config.public;
    return [
      {
        label: () => {
          if (busy()) return 'RACE IN PROGRESS';
          // Public rooms: everybody (the host too) readies up and the race starts by itself.
          const over = tourOver(o().room);
          if (o().isHost && !pub()) return everyoneReady() ? (over ? 'START A NEW TOURNAMENT' : 'START RACE') : 'START RACE (WAITING)';
          return o().myInfo?.ready ? 'READY: YES' : 'READY: NO';
        },
        disabled: () => busy() || (o().isHost && !pub() && !everyoneReady()),
        select: () => (o().isHost && !pub() ? o().start() : o().setReady(!o().myInfo?.ready)),
      },
      {
        label: () => {
          const r = o().room;
          const n = r?.config.tour.length ?? 1;
          return n > 1 ? `TOURNAMENT: ${n} TRACKS` : `TRACK: ${(r?.tourNames[0] ?? '').toUpperCase()}`;
        },
        select: () => this.openPage('TRACKS', () => this.tourItems(), o().isHost ? 'ENTER REMOVES A TRACK   ←→ MOVES IT   ESC BACK' : 'THE HOST CHOOSES THE TRACKS'),
      },
      { label: () => (o().isHost ? 'RACE SETTINGS' : 'RACE SETTINGS (HOST CHOOSES)'), select: () => this.openPage('RACE SETTINGS', this.roomSettingItems()) },
      {
        label: () => (o().room?.config.upgrades === false ? 'SHOP: CLOSED' : `SHOP  $${o().profile?.money ?? '...'}`),
        disabled: () => busy() || o().room?.config.upgrades === false,
        select: () => this.openOnlineShop(),
      },
      {
        label: () => ((o().room?.config.tour.length ?? 1) > 1 ? 'NEW TOURNAMENT' : 'NEW SEASON'),
        disabled: () => notHost() || busy() || !o().room?.races,
        select: () => o().newSeason(),
      },
      { label: () => 'COPY INVITE LINK', select: () => this.copyInvite() },
      { label: () => 'LEAVE ROOM', select: () => this.leaveRoom() },
    ];
  }

  /** What the host decides for the room's races (others see them greyed out). */
  private roomSettingItems(): MenuItem[] {
    const o = () => this.online;
    const cfg = () => o().room?.config;
    const notHost = () => !o().isHost;
    const pub = () => !!cfg()?.public;
    return [
      { label: () => elimLapsLabel(cfg()?.public ? 'race' : cfg()?.mode, cfg()?.track ?? '') ?? lapsLabel(cfg()?.track ?? '', cfg()?.laps ?? 3), disabled: notHost, change: (d: number) => o().configure({ laps: 1 + cycle((cfg()?.laps ?? 3) - 1, 9, d) }) },
      { label: () => `COMPUTER CARS: ${cfg()?.ai ?? 0}`, disabled: notHost, change: (d: number) => o().configure({ ai: cycle(cfg()?.ai ?? 0, 8, d) }) },
      {
        label: () => `DIFFICULTY: ${DIFFICULTIES[cfg()?.difficulty ?? 1]}`,
        disabled: notHost,
        change: (d: number) => o().configure({ difficulty: cycle(cfg()?.difficulty ?? 1, 3, d) }),
      },
      { label: () => `WEAPONS: ${cfg()?.weapons === false ? 'OFF' : 'ON'}`, disabled: notHost, change: () => o().configure({ weapons: cfg()?.weapons === false }) },
      {
        // Damage wears the car, or only a wreck (and its tow) costs time.
        label: () => `DAMAGE: ${cfg()?.damageSlows === false ? 'TOW ONLY' : 'SLOWS CAR'}`,
        disabled: notHost,
        change: () => o().configure({ damageSlows: cfg()?.damageSlows === false }),
      },
      {
        label: () => `LEAGUE: ${LEAGUE_NAMES[leagueOf(cfg()?.league)]}`,
        disabled: notHost,
        change: (d: number) => o().configure({ league: LEAGUES[cycle(LEAGUES.indexOf(leagueOf(cfg()?.league)), LEAGUES.length, d)] }),
      },
      roomWeatherItem(cfg, notHost, (c) => o().configure(c)),
      roomModeItem(cfg, notHost, (c) => o().configure(c)),
      { label: () => `UPGRADES: ${cfg()?.upgrades === false ? 'OFF' : 'ON'}`, disabled: notHost, change: () => o().configure({ upgrades: cfg()?.upgrades === false }) },
      {
        label: () => `ROOM: ${pub() ? 'PUBLIC - IN THE ROOM LIST' : 'PRIVATE - CODE ONLY'}`,
        disabled: notHost,
        change: () => o().configure({ public: !pub() }),
      },
    ];
  }

  /** The tournament page: random or all game tracks, the chosen ones in order, add one. */
  private tourItems(): MenuItem[] {
    const o = this.online;
    const notHost = () => !o.isHost || o.room?.state === 'race';
    const tour = o.room?.config.tour ?? [];
    const done = o.room?.tourIndex ?? 0;
    const games = TRACK_LIST.map((t) => t.id);
    const items: MenuItem[] = [
      {
        label: () => `RANDOM: ${this.randomTracks} GAME TRACK${this.randomTracks === 1 ? '' : 'S'}`,
        disabled: notHost,
        change: (d: number) => (this.randomTracks = 1 + cycle(this.randomTracks - 1, games.length, d)),
        select: () => this.sendTour([...games].sort(() => Math.random() - 0.5).slice(0, this.randomTracks)),
      },
      { label: () => 'ALL GAME TRACKS', disabled: notHost, select: () => this.sendTour(games) },
    ];
    tour.forEach((id, i) => {
      const name = (o.room?.tourNames[i] ?? trackName(id)).toUpperCase();
      const state = tour.length < 2 ? '' : i < done ? ' - DONE' : i === done ? ' - NEXT' : '';
      items.push({
        label: () => `${i + 1}. ${name}${state}`,
        disabled: notHost,
        change: (d: number) => {
          const j = i + d;
          if (j < 0 || j >= tour.length) return;
          const t = [...tour];
          [t[i], t[j]] = [t[j], t[i]];
          this.sendTour(t);
        },
        select: () => {
          if (tour.length > 1) this.sendTour(tour.filter((_, k) => k !== i));
        },
      });
    });
    items.push({
      label: () => (tour.length >= TOUR_MAX ? `ADD A TRACK (${TOUR_MAX} AT MOST)` : 'ADD A TRACK'),
      disabled: () => notHost() || tour.length >= TOUR_MAX,
      select: () => this.openPage('ADD A TRACK', [...games, ...myTracks().map((t) => t.id).filter(playable)].map((id) => ({
        label: () => `${trackName(id).toUpperCase()}${isCustomId(id) ? ' (MINE)' : ''}`,
        select: () => {
          this.sendTour([...(o.room?.config.tour ?? []), id]);
          this.closePage();
        },
      }))),
    });
    return items;
  }

  /** Host: the tournament's tracks (player tracks go to the server first, to be checked). */
  private sendTour(tour: string[]): void {
    const o = this.online;
    for (const id of new Set(tour)) {
      if (!isCustomId(id) || o.roomTracks.has(id)) continue;
      const mine = myTracks().find((t) => t.id === id);
      if (mine) o.sendTrack(mine.code);
    }
    o.configure({ tour: tour.slice(0, TOUR_MAX) });
  }

  /** One line about the room's next race: track, laps, cars, weapons, class. */
  private raceSummary(room: RoomInfo): string {
    const c = room.config;
    const track = (room.tourNames[Math.min(room.tourIndex, c.tour.length - 1)] ?? trackName(c.track)).toUpperCase();
    const sky = weatherNote(roomWeather(c), snowyTrack(c.track));
    return `${track}   ${roomElimNote(c) ?? `${raceLaps(c.track, c.laps)} LAPS`}   ${c.ai} AI   WEAPONS ${c.weapons === false ? 'OFF' : 'ON'}   ${LEAGUE_NAMES[leagueOf(c.league)]}${sky ? `   ${sky}` : ''}`;
  }

  /** The public room list (refreshed every few seconds while shown). */
  private toRooms(): void {
    this.online.commitName();
    this.mode = 'rooms';
    this.roomsMenu.index = 0;
    this.roomsPoll = 0;
    this.online.publicRooms = null;
    this.online.list();
  }

  private roomItems() {
    const o = this.online;
    const rooms = o.publicRooms;
    const items: { label: () => string; select: () => void; disabled?: () => boolean }[] = [];
    if (!rooms) items.push({ label: () => (o.state === 'failed' ? 'SERVER NOT REACHABLE' : 'LOOKING FOR ROOMS...'), select: () => o.list(), disabled: () => true });
    else if (!rooms.length) items.push({ label: () => 'NO PUBLIC ROOMS YET - OPEN ONE', select: () => o.create(true) });
    for (const r of rooms ?? []) {
      const track = `${r.trackName.toUpperCase()}${r.tour > 1 ? ` ${r.tourIndex + 1}/${r.tour}` : ''}`;
      const state = r.state === 'race' ? 'RACING' : 'WAITING';
      items.push({ label: () => `${track}  ${r.players}/8 PLAYERS  ${state}  - ${r.host}`, select: () => o.join(r.code) });
    }
    items.push({ label: () => 'QUICK MATCH', select: () => o.quick() });
    items.push({ label: () => 'BACK', select: () => (this.mode = 'online') });
    return items;
  }

  private openOnlineShop(): void {
    const o = this.online;
    this.mode = 'shop';
    this.shop = this.makeShop({
      title: () => `SHOP - ROOM ${o.room?.code ?? ''}`,
      profile: () => o.profile,
      buy: (item) => o.buy(item),
      doneLabel: () => 'BACK TO LOBBY',
      done: () => this.toLobby(),
      weapons: () => o.room?.config.weapons !== false,
    });
  }

  private copyInvite(): void {
    const code = this.online.room?.code;
    if (!code) return;
    const link = inviteLink(code);
    copyLink(link).then(
      () => this.flashMessage('INVITE LINK COPIED'),
      () => this.flashMessage(link, 4),
    );
  }

  /** The current race if it is an online one. */
  get netRace(): OnlineSession | null {
    return this.session instanceof OnlineSession ? this.session : null;
  }

  toOnline(): void {
    if (this.mode === 'race') this.toTitle();
    this.mode = this.online.room ? 'lobby' : 'online';
    this.online.connect();
  }

  /** Track and class the lobby background shows. */
  private lobbyShows = '';

  /**
   * The lobby shows the room's track racing in the background, so its meshes
   * and shaders are ready when the race starts (building them then made the
   * first seconds of an online race stutter).
   */
  private toLobby(resetMenu = true): void {
    const room = this.online.room;
    const cfg = room?.config;
    this.lobbyShows = room ? lobbyKey(room) : '';
    // A player track still being checked isn't here yet: keep what shows until it is.
    this.showAttract('lobby', cfg && trackDef(cfg.track) ? { track: cfg.track, league: leagueOf(cfg.league) } : undefined);
    if (resetMenu) this.lobbyMenu.index = 0;
  }

  leaveRoom(): void {
    this.online.leave();
    this.showAttract('online');
  }

  private startOnlineRace(s: OnlineSession): void {
    this.pages = [];
    this.pauseSub = null;
    this.mode = 'race';
    this.paused = false;
    this.pitHinted = false;
    this.boostHinted = false;
    this.lastLights = 0;
    this.setSession(s);
  }

  private soundItems(): MenuItem[] {
    const s = this.settings;
    const changed = () => saveSettings(s);
    const clamp10 = (v: number) => Math.max(0, Math.min(10, v));
    const bar = (v: number) => '■'.repeat(v) + '□'.repeat(10 - v);
    return [
      {
        label: () => `MUSIC: ${MUSIC_MODES[s.musicMode]}`,
        change: (d: number) => {
          s.musicMode = cycle(s.musicMode, 3, d);
          this.music.setMode(s.musicMode as MusicMode);
          changed();
        },
      },
      {
        label: () => `MUSIC VOLUME ${bar(s.musicVolume)}`,
        change: (d: number) => {
          s.musicVolume = clamp10(s.musicVolume + d);
          this.music.setVolume(s.musicVolume / 10);
          changed();
        },
      },
      {
        label: () => `SOUND VOLUME ${bar(s.soundVolume)}`,
        change: (d: number) => {
          s.soundVolume = clamp10(s.soundVolume + d);
          this.audio.setVolume((s.soundVolume / 10) * 0.9);
          changed();
        },
      },
      { label: () => 'NEXT SONG  (N)', select: () => this.music.next() },
      {
        label: () => (this.music.own.size ? `MY MUSIC: ${this.music.own.size} FILES - CLEAR` : 'MY MUSIC: DROP .MOD/.XM FILES ON THE GAME'),
        disabled: () => this.music.own.size === 0,
        select: () => void this.music.clearOwn().then(() => this.flashMessage('MY MUSIC CLEARED')),
      },
      { label: () => 'MUSIC CREDITS', select: () => (this.mode = 'credits') },
    ];
  }

  private displayItems(): MenuItem[] {
    const s = this.settings;
    const changed = () => saveSettings(s);
    return [
      this.cameraItem(),
      this.camHeightItem(),
      {
        label: () => `TIME: ${moodById(s.mood).name}`,
        change: (d: number) => {
          const i = MOODS.findIndex((m) => m.id === s.mood);
          s.mood = MOODS[cycle(i, MOODS.length, d)].id;
          this.setMood(moodById(s.mood));
          changed();
        },
      },
      {
        label: () => (s.graphics === 0 ? `GRAPHICS: AUTO (${QUALITY_NAMES[this.autoQuality]})` : `GRAPHICS: ${QUALITY_NAMES[s.graphics - 1]}`),
        change: (d: number) => {
          s.graphics = cycle(s.graphics, 4, d);
          // Choosing AUTO again starts from the top.
          if (s.graphics === 0) {
            this.autoQuality = 0;
            try {
              localStorage.removeItem(AUTO_QUALITY_KEY);
            } catch {
              // Fine.
            }
          }
          this.applyQuality();
          changed();
        },
      },
    ];
  }

  private controlItems(): MenuItem[] {
    const s = this.settings;
    const bindings: MenuItem = {
      label: () => 'KEYS AND GAMEPAD',
      select: () => {
        this.mode = 'controls';
        this.controlsScreen.menu.index = 0;
      },
    };
    if (MOBILE) return [bindings];
    return [
      bindings,
      this.touchSteerItem(),
      {
        label: () => `TOUCH GAS: ${{ thumb: 'AUTO WHILE THUMB IS DOWN', always: 'AUTO ALWAYS', button: 'GAS BUTTON' }[s.touchGas]}`,
        change: (d: number) => {
          const modes = ['thumb', 'always', 'button'] as const;
          s.touchGas = modes[cycle(modes.indexOf(s.touchGas), 3, d)];
          this.touch.gasMode = s.touchGas;
          this.touch.relayout();
          saveSettings(s);
        },
      },
    ];
  }

  private playerItems(): MenuItem[] {
    return [
      {
        label: () => `YOUR NAME: ${this.online.name}`,
        text: { get: () => this.online.name, set: (v: string) => (this.online.name = v), max: 12, allowed: /[A-Z0-9 ._-]/ },
        select: () => {
          this.online.commitName();
          this.flashMessage(`HELLO ${this.online.name}!`, 1.5);
        },
      },
    ];
  }

  /** CAMERA: north-up (classic) or following the car from behind. */
  /** How the left thumb steers on touch screens (Options and, on touch, the pause menu). */
  private get muteScope(): MuteScope {
    return this.mode === 'race' ? 'race' : 'menu';
  }

  /** Sound is switched off where we are (menus and races each have their own switch). */
  private get silentHere(): boolean {
    return this.audio.muted[this.muteScope];
  }

  /** Where the title screen's sound on/off button was drawn (UI pixels). */
  private soundButton: { x: number; y: number; w: number; h: number } | null = null;

  /** Sound on/off in the top right corner of the title screen. */
  private drawSoundButton(ctx: CanvasRenderingContext2D, W: number): void {
    // Keyboards toggle it with 5 (the mouse pointer hides while playing).
    const label = `${this.audio.muted.menu ? 'SOUND OFF' : 'SOUND ON'}${this.touch.enabled ? '' : ' (5)'}`;
    const w = textWidth(label) + 26;
    const h = 15;
    const x = W - w - 4;
    const y = 4;
    this.soundButton = { x, y, w, h: IOS ? this.touchTarget : h };
    ctx.fillStyle = 'rgba(8,10,24,0.72)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = this.audio.muted.menu ? '#6a7488' : '#ffd84a';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    // A little speaker: box, cone, and waves or a cross.
    const sx = x + 5;
    const sy = y + 5;
    ctx.fillRect(sx, sy + 1, 2, 3);
    ctx.fillRect(sx + 2, sy, 1, 5);
    ctx.fillRect(sx + 3, sy - 1, 1, 7);
    if (this.audio.muted.menu) {
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(sx + 6 + i, sy + i, 1, 1);
        ctx.fillRect(sx + 10 - i, sy + i, 1, 1);
      }
    } else {
      ctx.fillRect(sx + 6, sy + 1, 1, 3);
      ctx.fillRect(sx + 8, sy, 1, 5);
      ctx.fillRect(sx + 10, sy - 1, 1, 7);
    }
    drawText(ctx, label, x + 18, y + 4, { color: this.audio.muted.menu ? '#6a7488' : '#ffffff' });
  }

  /** How to drive with this device: touch, or the solo keyboard keys. */
  private controlsHelp(weapons: boolean): string[] {
    if (this.touch.enabled) {
      const how = {
        point: 'STEER: PUSH YOUR LEFT THUMB WHERE YOU WANT TO GO',
        slide: 'STEER: DRAG YOUR LEFT THUMB LEFT/RIGHT',
        buttons: 'STEER: THE ARROW BUTTONS',
        sides: 'STEER: HOLD THE LEFT OR RIGHT HALF OF THE SCREEN',
      }[this.touch.steerMode];
      const gas = { thumb: 'GAS: ON WHILE YOUR THUMB IS DOWN', always: 'GAS: THE CAR ACCELERATES BY ITSELF', button: 'GAS: HOLD THE GAS BUTTON' }[this.touch.gasMode];
      const lines = [how, `${gas}   DRIFT: HOLD DRIFT WHILE TURNING`];
      if (weapons) lines.push('WEAPONS: THE MISSILE, MINE, TURBO AND ITEM BUTTONS');
      return lines;
    }
    const c = this.controls.solo;
    const k = (a: Parameters<typeof keysLabel>[1]) => keysLabel(c, a);
    const lines = [
      `STEER ${k('left')} ${k('right')}   GAS ${k('gas')}   BRAKE ${k('brake')}`,
      `DRIFT: HOLD ${k('drift')} WHILE TURNING (OR LIFT OFF + GAS AGAIN)`,
    ];
    if (weapons) lines.push(`WEAPONS: ${k('fireFront')} MISSILE  ${k('fireRear')} MINE  ${k('turbo')} TURBO  ${k('special')} ITEM`);
    return lines;
  }

  private touchSteerItem() {
    const s = this.settings;
    return {
      label: () => `TOUCH STEERING: ${{ point: 'POINT WHERE TO GO', slide: 'SLIDE LEFT/RIGHT', buttons: 'ARROW BUTTONS' }[s.touchSteer]}`,
      change: (d: number) => {
        const modes = ['point', 'slide', 'buttons'] as const;
        s.touchSteer = modes[(modes.indexOf(s.touchSteer) + d + modes.length) % modes.length];
        this.touch.steerMode = s.touchSteer;
        this.touch.relayout();
        saveSettings(s);
      },
    };
  }

  private camHeightItem() {
    const s = this.settings;
    return {
      label: () => `CAMERA HEIGHT: ${CAM_HEIGHT_NAMES[s.camHeight]}`,
      change: (d: number) => {
        s.camHeight = (s.camHeight + d + CAM_HEIGHTS.length) % CAM_HEIGHTS.length;
        saveSettings(s);
      },
    };
  }

  private cameraItem() {
    const s = this.settings;
    return {
      label: () => `CAMERA: ${s.camera === 'follow' ? 'FOLLOW CAR (TURNS WITH IT)' : 'CLASSIC (NORTH UP)'}`,
      change: () => {
        s.camera = s.camera === 'follow' ? 'classic' : 'follow';
        this.camInit[0] = this.camInit[1] = false;
        saveSettings(s);
      },
    };
  }

  /** What the music should be doing for the current screen. */
  private musicScene(): MusicScene {
    const titleish: Mode[] = ['title', 'setup', 'editor', 'controls', 'help', 'records', 'achievements', 'paints', 'credits'];
    if (titleish.includes(this.mode) || (this.mode === 'page' && this.pageReturn === 'title')) return { kind: 'title' };
    if (this.mode === 'seasonEnd' || this.mode === 'standings' || this.showingResults) return { kind: 'results' };
    if (this.mode === 'race' && this.school) return { kind: 'title' };
    if (this.mode === 'race') {
      // A player track plays the song of a game track with its theme.
      const def = this.session.track.def;
      return { kind: 'race', track: isCustomId(def.id) ? (TRACK_LIST.find((t) => t.theme === def.theme)?.id ?? def.id) : def.id };
    }
    return { kind: 'menu' };
  }

  /** Back to the title screen with an all-AI race running behind the menu. */
  toTitle(): void {
    if (this.testDriving) return this.backToEditor();
    // From a daily challenge run: back to its page, with the board and your place.
    if (this.dailyRun && this.mode === 'race') return this.openDaily();
    this.showAttract('title');
  }

  /** A menu screen over the attract-mode race. */
  private showAttract(mode: Mode, over?: Partial<RaceSettings>): void {
    if (mode !== 'page') this.pages = [];
    this.mode = mode;
    this.paused = false;
    this.tuningPanel?.hide();
    this.setSession(attractSession({ ...this.settings, ...over }, cloneTuning(DEFAULT_TUNING)));
  }

  startRace(settings: RaceSettings, spec?: RaceSpec): void {
    this.pages = [];
    this.pauseSub = null;
    this.mode = 'race';
    this.paused = false;
    this.pitHinted = false;
    this.boostHinted = false;
    this.lastLights = 0;
    this.cupRace = !!spec;
    this.qualityWatch.grace = 4;
    // The tuning panel's handling only drives free practice; races use the stock car.
    const practice = !!settings.practice && !spec;
    // Time trial is practice with the stock car.
    const ownTuning = practice && !settings.timeTrial && !settings.school;
    if (!ownTuning) this.tuningPanel?.hide();
    else if (isTuned(this.tuning)) this.flashMessage('TUNED HANDLING (PAUSE > TUNE HANDLING)', 3);
    const league = leagueOf(spec?.league ?? settings.league);
    if (league !== 'standard') this.flashMessage(`${LEAGUE_NAMES[league]}!`, 2.5);
    this.setSession(new RaceSession({ ...settings }, ownTuning ? this.tuning : cloneTuning(DEFAULT_TUNING), spec?.seed, spec));
    // Quick races and practice with one person and a stock car can set verified records.
    const rs = this.session as RaceSession;
    // Player tracks have no world boards: their bests are kept here, with a stock car.
    this.localOnly = isCustomId(rs.track.def.id);
    // A race on a published track counts on the list (the server ignores the rest).
    if (this.localOnly && !this.testDriving && !this.playsCounted.has(rs.track.def.id)) {
      this.playsCounted.add(rs.track.def.id);
      countPlay(rs.track.def.id);
    }
    const checked = specProblem(this.localOnly ? { ...rs.spec, track: TRACK_LIST[0].id } : rs.spec) === null;
    // Lap records are set in the dry.
    const fair = (!this.localOnly || !(ownTuning && isTuned(this.tuning))) && weatherOf(rs.spec) === 'dry';
    this.replay = !spec && rs.playerCars.length === 1 && checked && fair ? new ReplayRecorder() : null;
    this.recordPending = false;
    this.recordNote = '';
    const tt = practice && !!settings.timeTrial && rs.playerCars.length === 1;
    this.lapTape = this.replay || tt ? new LapTape() : null;
    if (tt) {
      const key = boardKey(rs.track.def.id, rs.spec.league);
      const vs = this.ttEntry;
      const choice = ghostChoiceFor(this.localOnly);
      this.timeTrial = new TimeTrial(this.scene, {
        key, league: rs.league, local: this.localOnly, entry: vs?.entry, rank: vs?.rank,
        // Against a chosen entry: that ghost, and yours too if you race both.
        choice: vs ? (choice === 'both' ? 'both' : 'world') : choice,
        ...this.dailyRun?.ghosts(),
      });
    }
    // Achievements: a fresh race, and nothing counts if debug tools are in play.
    this.ach.startRace();
    this.achSummarySent = false;
    this.achSpoiled = this.params.debug || (practice && isTuned(this.tuning)) || !!settings.school;
    // The driving school: lessons on its own circuit, nothing else counts.
    this.school = settings.school ? new SchoolRun(this.schoolHost(), this.schoolStart) : null;
    trackRace({
      track: settings.school ? DEFAULT_TRACK : rs.track.def.id,
      mode: settings.school ? 'school' : this.cupRace ? (this.career ? 'career' : 'cup') : this.dailyRun ? 'daily' : practice ? 'practice' : isElimination(rs.spec) ? 'elimination' : 'quick',
      laps: Math.max(1, Math.min(99, rs.spec.laps)),
      opponents: Math.min(8, rs.settings.opponents),
      players: Math.max(1, Math.min(4, rs.playerCars.length)),
    });
  }

  private restartRace(): void {
    if (this.dailyRun) return this.startDaily();
    const s = this.session;
    if (!(s instanceof RaceSession)) return;
    this.startRace(s.settings, this.cupRace ? s.spec : undefined);
  }

  // --------------------------------------------------------- championship

  /** The shop for local player p before the next championship race. */
  private openCupShop(p: number): void {
    const cup = this.cup!;
    const humans = humanDrivers(cup);
    const d = humans[p];
    this.showAttract('shop');
    this.shop = this.makeShop({
      title: () => `${this.career ? `DIV ${this.career.division} - ` : ''}${humans.length > 1 ? `${d.name} - ` : ''}RACE ${cup.race + 1} OF ${cup.tracks.length}: ${trackName(cup.tracks[cup.race]).toUpperCase()}${cupWeatherNote(cup)}`,
      profile: () => d.profile,
      buy: (item) => {
        const err = buy(d.profile, item);
        if (!err) this.saveProgress();
        return err;
      },
      doneLabel: () => (p + 1 < humans.length ? `DONE - ${humans[p + 1].name} SHOPS` : 'START RACE'),
      done: () => (p + 1 < humans.length ? this.openCupShop(p + 1) : this.startCupRace()),
      weapons: () => cup.weapons,
    });
  }

  private startCupRace(): void {
    const cup = this.cup!;
    const spec = nextRaceSpec(cup);
    this.saveProgress();
    const players = humanDrivers(cup).length as 1 | 2;
    this.startRace({ ...this.settings, track: spec.track, laps: spec.laps, weapons: spec.weapons, players, practice: false }, spec);
  }

  /** Results confirmed: score the race and show the table. */
  private finishCupRace(): void {
    const cup = this.cup!;
    settleRace(cup, this.world);
    this.saveProgress();
    this.cupRace = false;
    this.showAttract('standings');
  }

  /** Save the championship, or the whole career when in one. */
  private saveProgress(): void {
    if (this.career) saveCareer(this.career);
    else saveCup(this.cup);
  }

  private toCareer(): void {
    this.cup = null;
    this.career = loadCareer();
    this.showAttract('career');
    this.careerMenu.index = this.career ? 0 : 1;
  }

  private makeShop(ctx: ShopContext): ShopScreen {
    return new ShopScreen(ctx, {
      onMove: () => playUi(this.audio, 'move'),
      onBuy: () => playUi(this.audio, 'buy'),
      onDeny: () => playUi(this.audio, 'deny'),
    });
  }

  private setSession(session: GameSession): void {
    if (this.askName) {
      this.askName = false;
      this.online.name = this.madeUpName;
    }
    this.sendRecord();
    this.replay = null;
    this.lapTape = null;
    this.timeTrial?.dispose();
    this.timeTrial = null;
    // The daily challenge's run (or its page) comes with its time of day.
    const daily = this.dailyNext;
    this.dailyNext = null;
    this.dailyRun = daily?.run ?? null;
    this.dailyMood(daily?.mood ?? null);
    this.school = null;
    if (this.view) this.view.dispose();
    if (this.track !== session.track) this.setTrack(session.track);
    this.session = session;
    this.view = new RaceView(this.scene, session, this.mood.lights, this.mood.headlight);
    this.view.markPlayers = this.mode === 'race';
    this.view.particles.density = QUALITY_PARTICLES[this.quality];
    this.view.effects.steam = this.steam;
    this.fireworks = 0;
    this.shake = 0;
    this.slowmo.reset();
    this.endPodium();
    this.endShowroom();
    this.podiumDone = false;
    const split = this.mode === 'race' && session.playerCars.length === 2;
    this.renderer.setSplit(split);
    for (const vp of this.renderer.viewports) {
      vp.cam.follow = false;
    }
    this.viewCar[0] = session.playerCars[0] ?? 0;
    this.viewCar[1] = session.playerCars[1] ?? 1;
    this.camInit[0] = this.camInit[1] = false;
    this.acc = 0;
  }

  private setTrack(track: Track): void {
    if (this.trackGroup) this.scene.remove(this.trackGroup);
    this.track = track;
    const g = new THREE.Group();
    g.add(buildTrackView(track));
    const props = buildProps(track);
    g.add(props.group);
    const keepOut = [...props.keepOut];
    this.steam = [];
    if (themeOf(track.def.theme).industry) {
      const plant = buildIndustry(track, keepOut);
      g.add(plant.group);
      keepOut.push(...plant.keepOut);
      this.steam = plant.steam;
    }
    const moving = new Set<THREE.Object3D>(props.nightLights);
    this.sceneryAnimate = null;
    const recipe = themeOf(track.def.theme).life;
    if (recipe) {
      const life = buildTrackLife(track, keepOut, recipe, props.pond);
      g.add(life.group);
      keepOut.push(...life.keepOut);
      for (const o of life.moving) moving.add(o);
      this.sceneryAnimate = life.animate;
    }
    const town = buildTown(track, track.def.theme, keepOut);
    g.add(town.group);
    keepOut.push(...town.keepOut);
    this.windowMats = town.windows;
    g.add(buildScenery(track, keepOut));
    const shadows = contactShadows(g, new Set<THREE.Material>(town.windows));
    if (shadows) g.add(shadows);
    // Merge the many small static meshes into a few per area (draw calls).
    batchStatic(g, new Set(town.windows), moving);
    this.debugView = buildTrackDebugView(track, this.tuning);
    g.add(this.debugView);
    this.nightLights = props.nightLights;
    this.lampBulbs = props.bulbs;
    this.lampPools = props.pools;
    this.trackGroup = g;
    this.scene.add(g);
    this.setMood(this.mood);
  }

  setMood(mood: Mood): void {
    this.mood = mood;
    this.scene.background = new THREE.Color(mood.background);
    this.hemi.color.set(mood.skyColor);
    this.hemi.groundColor.set(mood.groundColor);
    this.hemi.intensity = mood.hemiIntensity;
    this.sun.color.set(mood.sunColor);
    this.sun.intensity = mood.sunIntensity;
    this.sunDir.copy(mood.sunDir);
    // Light-space basis matching the shadow camera's lookAt (world up = +y).
    this.sunRight.crossVectors(new THREE.Vector3(0, 1, 0), this.sunDir).normalize();
    this.sunUp.crossVectors(this.sunDir, this.sunRight).normalize();
    const g = this.renderer.grade;
    g.tint.copy(mood.tint);
    g.lift.copy(mood.lift);
    g.exposure = mood.exposure;
    g.saturation = mood.saturation;
    g.bloom = mood.bloom;
    g.bloomThreshold = mood.bloomThreshold;
    if (this.view) this.view.particles.light.value = mood.particleLight;
    this.lampBulbs?.color.setRGB(mood.lights ? 5 : 0.55, mood.lights ? 4.4 : 0.55, mood.lights ? 3.2 : 0.5);
    this.lampPools?.color.setRGB(0.95 * mood.lampLight, 0.8 * mood.lampLight, 0.56 * mood.lampLight);
    for (const o of this.nightLights) o.visible = mood.lights;
    for (const m of this.windowMats) m.emissiveIntensity = mood.lights ? (mood.id === 'night' ? 2.2 : 1.1) : 0;
    this.view?.setLights(mood.lights, mood.headlight);
  }

  private syncPauseMenu(): void {
    const want = this.school ? this.schoolPauseItems : this.pauseAll.filter((it) => it !== this.tuneItem || this.practicing);
    if (want.length !== this.pauseMenu.items.length) this.pauseMenu.items = want;
  }

  /** Free practice on this device (where the tuning panel's handling applies). */
  private get practicing(): boolean {
    const s = this.session;
    return this.mode === 'race' && !this.netRace && s instanceof RaceSession && !!s.settings.practice && !s.settings.timeTrial && !s.settings.school && !this.cupRace;
  }

  async openTuning(force = false): Promise<void> {
    if (!force && !this.practicing) {
      this.flashMessage('TUNING: FREE PRACTICE ONLY', 2);
      return;
    }
    if (this.tuningPanel) {
      this.tuningPanel.toggle();
      return;
    }
    this.tuningPanel = await openTuningPanel(
      this.tuning,
      { cam: this.renderer.viewports[0].cam, lookAhead: this.lookAhead },
      (text) => this.flashMessage(text, 2),
    );
  }

  get world() {
    return this.session.world;
  }

  /** The results table shows a moment after the race has ended. */
  get showingResults(): boolean {
    const race = this.session.world.race;
    return this.mode === 'race' && race.phase === RacePhase.Finished && this.session.world.tick >= race.endTick + 72;
  }

  /** The first local player's car (or the followed car on the title screen). */
  get player() {
    return this.session.world.cars[this.viewCar[0]];
  }

  start(): void {
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------- main loop

  private readonly frame = (nowMs: number): void => {
    requestAnimationFrame(this.frame);
    const now = nowMs / 1000;
    if (this.last < 0) this.last = now;
    // The online clock gets the real time that passed (a slow frame must not
    // lose time against the server); everything else at most 0.1 s a frame.
    const realDt = Math.min(1, now - this.last);
    const dt = Math.min(0.1, realDt);
    this.last = now;
    this.time += dt;
    if (this.mode === 'editor' && this.editor) {
      // The editor draws on its own canvas; the game waits behind it.
      this.editor.frame(dt);
      this.updateAudio();
      if (this.audio.ctx) this.music.play(this.musicScene());
      this.input.keyboard.endFrame();
      return;
    }
    this.touch.tick(dt);
    // A touchscreen laptop turns the touch controls on with the first touch:
    // bigger UI pixels follow along then (idempotent, cheap).
    this.renderer.setUiBoost(this.touch.enabled);
    this.handleKeys(dt);
    const net = this.netRace;
    let alpha: number;
    if (net) {
      // Online the race never pauses; the server's clock rules.
      this.online.update();
      net.net.update(realDt, this.netHooks);
      alpha = net.net.alpha;
    } else {
      if (!this.paused) this.slowmo.update(dt);
      this.acc = this.paused ? 0 : this.acc + dt * this.slowmo.timeScale;
      let steps = 0;
      while (this.acc >= DT && steps < 6) {
        this.fixedStep();
        this.acc -= DT;
        steps++;
      }
      if (steps === 6) this.acc = 0;
      alpha = this.acc / DT;
    }
    if (this.audio.ctx) this.music.play(this.musicScene());
    this.renderFrame(alpha, dt);
    this.watchQuality(dt);
    this.input.keyboard.endFrame();
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
  };

  private readonly netHooks = {
    sample: (p: number, out: CarInput) => {
      if (this.paused) return copyInput(out, NEUTRAL_INPUT);
      return this.input.sample(this.playerInputs()[p], out, p === 0);
    },
    before: () => this.view.beforeStep(),
    after: () => {
      this.view.afterStep();
      this.handleEvents();
    },
    corrected: (drift: { dx: number; dz: number; dh: number }[]) => this.view.correct(drift),
  };

  /** The menu that has the keyboard on the current screen. */
  get activeMenu(): Menu | null {
    if (this.askName && this.showingResults && !this.podium) return this.nameMenu;
    if (this.mode === 'title') return this.titleMenu;
    if (this.mode === 'setup') return this.setupMenu;
    if (this.mode === 'page') return this.pages[this.pages.length - 1]?.menu ?? null;
    if (this.mode === 'online') return this.onlineMenu;
    if (this.mode === 'lobby') return this.lobbyMenu;
    if (this.mode === 'rooms') return this.roomsMenu;
    if (this.mode === 'cup') return this.cupMenu;
    if (this.mode === 'controls') return this.controlsScreen.menu;
    if (this.mode === 'career') return this.careerMenu;
    if (this.mode === 'shop') return this.shop?.menu ?? null;
    return this.paused ? (this.pauseSub ?? this.pauseMenu) : null;
  }

  private handleKeys(dt: number): void {
    const kb = this.input.keyboard;
    this.audio.setSilent(this.silentHere);
    this.nav.textMode = this.activeMenu?.typing ?? false;
    const nav = this.nav.poll(dt);
    if (this.swallowNav) {
      this.swallowNav = false;
      return;
    }
    this.updateTouch(nav);
    if (this.nav.textMode || (this.mode === 'controls' && this.controlsScreen.capturing)) {
      // Letters and digits go into the text field.
      this.handleMenus(nav);
      this.updateTextBridge();
      return;
    }
    if (kb.wasPressed('Digit1') && this.debugView) this.debugView.visible = !this.debugView.visible;
    if (kb.wasPressed('Digit2')) this.showTelemetry = !this.showTelemetry;
    if (kb.wasPressed('Digit3')) {
      this.renderer.crt = (this.renderer.crt + 1) % 3;
      this.flashMessage(['CRT OFF', 'CRT SCANLINES', 'CRT FULL'][this.renderer.crt]);
    }
    if (kb.wasPressed('Digit4')) {
      this.renderer.paletteMode = ((this.renderer.paletteMode + 1) % 3) as PaletteModeId;
      this.flashMessage(PALETTE_MODE_NAMES[this.renderer.paletteMode]);
    }
    if (kb.wasPressed('KeyM')) {
      this.setMood(MOODS[(MOODS.indexOf(this.mood) + 1) % MOODS.length]);
      this.flashMessage(this.mood.name);
    }
    if (kb.wasPressed('Digit5')) {
      // Menus and races each keep their own on/off.
      const scope = this.muteScope;
      this.audio.setMuted(scope, !this.audio.muted[scope]);
      this.flashMessage(`${scope === 'race' ? 'RACE ' : ''}SOUND ${this.audio.muted[scope] ? 'OFF' : 'ON'}`);
    }
    if (kb.wasPressed('Digit0')) void this.openTuning();
    if (kb.wasPressed('KeyN')) this.music.next();
    const pad = this.input.firstActivePad();
    if (pad >= 0) this.padIndex = pad;
    if (this.school) this.schoolDevice = this.touch.enabled ? 'touch' : kb.anyPressed ? 'keys' : pad >= 0 ? 'pad' : this.schoolDevice;
    // Native back gestures send Escape and should keep touch driving active.
    const keyboardActive = kb.anyPressed && (!MOBILE || kb.presses.some((code) => code !== 'Escape'));
    if ((pad >= 0 || keyboardActive) && this.mode === 'race') this.touch.enabled = false;

    this.handleMenus(nav);
    this.updateTextBridge();
  }

  /** Touch: BACK button, showing the race controls, pausing when held upright. */
  private updateTouch(nav: NavState): void {
    const t = this.touch;
    this.renderer.setUiBoost(t.enabled);
    if (t.enabled && this.backRect && nav.click) {
      const r = this.backRect;
      if (nav.pointerX >= r.x && nav.pointerX < r.x + r.w && nav.pointerY >= r.y && nav.pointerY < r.y + r.h) {
        nav.back = true;
        nav.click = false;
      }
    }
    const racing = this.mode === 'race' && !this.paused && !this.showingResults && this.session.playerCars.length > 0;
    // Native phones can switch back from a pad or keyboard on the first touch.
    t.setVisible(racing && (MOBILE ? this.session.playerCars.length === 1 : t.enabled));
    if (t.pauseTapped) {
      t.pauseTapped = false;
      nav.pause = true;
    }
    // Upright phone: the race waits (offline) until it is turned sideways.
    const portrait = t.enabled && this.renderer.deviceH > this.renderer.deviceW;
    if (portrait && this.mode === 'race' && !this.paused && !this.showingResults && !this.netRace) {
      this.paused = true;
      this.pauseMenu.index = 0;
    }
  }

  /** The phone keyboard goes away when the text field is no longer selected. */
  private updateTextBridge(): void {
    const menu = this.activeMenu;
    const item = menu?.typing ? menu.items[menu.index] : null;
    if (!item?.text && this.textBridge.open) this.textBridge.close();
    this.textBridge.submitted = false;
  }

  /** Fullscreen and landscape on phones (not when installed: already full). */
  private goFullscreen(): void {
    if (document.fullscreenElement || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) return;
    const el = document.documentElement;
    if (!el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => {
        // Not allowed here (iPhone Safari): play in the browser window.
      });
  }

  private handleMenus(nav: NavState): void {
    const kb = this.input.keyboard;
    if (this.mode === 'title') {
      const b = this.soundButton;
      if (nav.click && b && nav.pointerX >= b.x && nav.pointerX < b.x + b.w && nav.pointerY >= b.y && nav.pointerY < b.y + b.h) {
        this.audio.setMuted('menu', !this.audio.muted.menu);
        return;
      }
      this.titleMenu.handle(nav);
      return;
    }
    if (this.mode === 'setup') {
      if (nav.back) this.toTitle();
      else this.setupMenu.handle(nav);
      return;
    }
    if (this.mode === 'page') {
      const page = this.pages[this.pages.length - 1];
      if (!page || nav.back) this.closePage();
      else page.menu.handle(nav);
      return;
    }
    if (this.mode === 'online') {
      if (nav.back) this.toTitle();
      else this.onlineMenu.handle(nav);
      return;
    }
    if (this.mode === 'lobby') {
      this.lobbyMenu.handle(nav);
      return;
    }
    if (this.mode === 'cup') {
      if (nav.back) this.toTitle();
      else this.cupMenu.handle(nav);
      return;
    }
    if (this.mode === 'shop') {
      if (nav.back && this.netRace === null && this.online.room && !this.cup) this.toLobby();
      else this.shop?.handle(nav);
      return;
    }
    if (this.mode === 'controls') {
      this.controlsScreen.handle(nav);
      return;
    }
    if (this.mode === 'records') {
      this.recordsScreen.handle(nav);
      return;
    }
    if (this.mode === 'achievements') {
      this.achievementsScreen.handle(nav);
      return;
    }
    if (this.mode === 'paints') {
      this.paintShop.handle(nav);
      return;
    }
    if (this.mode === 'rooms') {
      if (nav.back) this.mode = 'online';
      else this.roomsMenu.handle(nav);
      return;
    }
    if (this.mode === 'help') {
      // Short screens: the tips come in pages.
      if (!nav.back && (nav.confirm || nav.click || nav.right) && this.helpPage + 1 < this.helpPages) this.helpPage++;
      else if (nav.back || nav.confirm || nav.click || nav.left || nav.right) {
        this.mode = 'title';
        this.helpPage = 0;
      }
      return;
    }
    if (this.mode === 'credits') {
      if (nav.back || nav.confirm || nav.click) this.mode = 'page';
      return;
    }
    if (this.mode === 'career') {
      if (nav.back) this.toTitle();
      else this.careerMenu.handle(nav);
      return;
    }
    if (this.mode === 'seasonEnd') {
      if (nav.confirm || nav.click) this.toCareer();
      return;
    }
    if (this.mode === 'standings') {
      if (nav.confirm || nav.click) {
        const cup = this.cup!;
        if (isOver(cup) && this.career) {
          // Season over: bonus, promotion, and the next season set up.
          const season = endSeason(this.career);
          if (!this.params.debug) this.ach.feed({ kind: 'season', outcome: season.outcome });
          this.cup = this.career.cup;
          saveCareer(this.career);
          this.mode = 'seasonEnd';
          this.fireworks = 0;
        } else if (isOver(cup)) {
          saveCup(null);
          this.cup = null;
          this.toTitle();
        } else {
          this.openCupShop(0);
        }
      }
      return;
    }
    if (this.podium) {
      // Enter, a tap or a pad button goes straight on to the results.
      if ((nav.confirm || nav.click || nav.back) && this.podium.time > 0.35) this.endPodium();
      return;
    }
    if (this.showingResults && this.askName) {
      if (nav.back) this.submitNamedRecord(false);
      else this.nameMenu.handle(nav);
      return;
    }
    if (this.elimSkip(nav)) return;
    if (this.showingResults) {
      if (nav.confirm || nav.click || nav.back) {
        if (this.cupRace && this.cup) this.finishCupRace();
        else if (this.netRace && this.online.room) this.toLobby();
        else if (this.netRace) this.showAttract('online');
        else this.toTitle();
      }
      return;
    }
    if (this.paused) {
      if (nav.back && this.school?.finished) {
        // The lesson menu stays until a choice is made.
      } else if (nav.back && this.pauseSub) this.pauseSub = null;
      else if (nav.back) this.paused = false;
      else if (this.pauseSub) this.pauseSub.handle(nav);
      else {
        this.syncPauseMenu();
        this.pauseMenu.handle(nav);
      }
      return;
    }
    if (nav.pause) {
      this.paused = true;
      this.haptics.stop();
      this.pauseSub = null;
      this.pauseMenu.index = 0;
    }
  }

  /**
   * Every local player is out of an offline elimination race: Enter (not the
   * missile key) or the touch button runs the rest of the race at once. The
   * race is deterministic, so the result is the one watching it would give.
   */
  private elimSkip(nav: NavState): boolean {
    const s = this.session;
    if (this.mode !== 'race' || this.paused || this.netRace || !(s instanceof RaceSession)) return false;
    const w = s.world;
    if (w.race.phase === RacePhase.Finished || !canSkip(w, s.playerCars)) return false;
    const kb = this.input.keyboard;
    const r = this.elimSkipRect;
    const tapped = !!r && nav.click && nav.pointerX >= r.x && nav.pointerX < r.x + r.w && nav.pointerY >= r.y && nav.pointerY < r.y + r.h;
    if (!(tapped || (nav.confirm && !kb.wasPressed('Space')))) return false;
    for (let k = 0; k < 60 * 60 * 30 && w.race.phase !== RacePhase.Finished; k++) s.step();
    w.tick = Math.max(w.tick, w.race.endTick + 72);
    for (let i = 0; i < w.cars.length; i++) this.view.snap(i);
    this.slowmo.reset();
    this.elimSkipRect = null;
    return true;
  }

  /** After typing a name for the world board (or skipping it): send the record. */
  private submitNamedRecord(named: boolean): void {
    this.askName = false;
    if (named && this.online.name.trim()) this.online.commitName();
    else this.online.name = this.madeUpName;
    this.sendRecord();
  }

  /** Where this race's records go: the track, per league. */
  private recordKey(): string {
    const s = this.session;
    return boardKey(s.track.def.id, s instanceof RaceSession ? s.spec.league : undefined);
  }

  /** Top speed of a car's handling (engine sound), whatever its league or upgrades. */
  private vTop(car: number): number {
    const t = (this.session as { tunings?: readonly CarTuning[] }).tunings;
    return (t?.[car] ?? t?.[0] ?? this.tuning).vTop;
  }

  /** Send a new personal best lap to the world boards (the server replays the race to check it). */
  private sendRecord(): void {
    const rec = this.replay;
    const s = this.session;
    if (!rec || !this.recordPending || !(s instanceof RaceSession)) return;
    this.recordPending = false;
    // The tuning panel changes the physics: such laps can't be checked.
    const stock = JSON.stringify(leagueTuning(DEFAULT_TUNING, s.spec.league));
    if (rec.spoiled || s.tunings.some((t) => JSON.stringify(t) !== stock)) return;
    const track = s.track.def.name.toUpperCase();
    const note = (text: string) => {
      this.recordNote = text;
      this.flashMessage(text, 3.5);
    };
    void submitRecord({ v: PROTOCOL_VERSION, name: this.online.name, spec: s.spec, replay: rec.encode() }).then((r) => {
      if (r.ok && r.rank) note(`WORLD TOP 10: #${r.rank} ON ${track}!`);
      else if (r.ok) note('LAP CHECKED - NOT IN THE WORLD TOP 10 YET');
      else note(r.error === 'offline' ? 'OFFLINE - LAP NOT SENT' : `LAP NOT ACCEPTED (${(r.error ?? '').toUpperCase()})`);
    });
  }

  /** What unlocks paint jobs: achievements and the medals won. */
  private paintUnlocks() {
    return { achieved: (id: string) => this.ach.isUnlocked(id), medals: medalTotals(this.medals).atLeast };
  }

  /** The paint shop: the car bodies on a stage over the start straight. */
  private openPaints(): void {
    this.showAttract('paints');
    this.view.show(false);
    this.showroom = new Showroom(this.scene, this.track, this.settings.league);
    // Glossy paint and headlights would bloom into big blobs at this zoom.
    this.showroomBloom = this.renderer.grade.bloom;
    this.renderer.grade.bloom = 0;
    this.paintShop.open();
  }

  private endShowroom(): void {
    if (!this.showroom) return;
    this.showroom.dispose();
    this.showroom = null;
    this.renderer.grade.bloom = this.showroomBloom;
  }

  /** The local player's race is over: tell the achievements how it went. */
  private achRaceSummary(place: number, car: CarState, online: boolean): void {
    if (this.achSummarySent || this.achSpoiled) return;
    this.achSummarySent = true;
    const s = this.session;
    const r: RaceSummary = {
      track: s.track.def.id,
      league: s.league ?? 'standard',
      mode: online ? 'online' : this.cupRace ? (this.career ? 'career' : 'cup') : 'quick',
      cars: s.world.cars.length,
      place,
      laps: s.world.race.laps,
      weapons: !!s.world.race.weapons,
      night: this.mood.lights,
      kills: car.kills,
      damage: car.damage,
      live: !online,
      elimination: !!s.world.elim,
      eliminated: car.outOrder > 0,
      start: car.id + 1,
    };
    this.ach.feed({ kind: 'race', r });
  }

  /** Online, once the results show (the race was predicted until then): did this player place? */
  private achOnlineResult(): void {
    const net = this.netRace?.net;
    if (!net || this.achSummarySent || !this.showingResults || net.spectating) return;
    const id = this.session.playerCars[0];
    const place = this.world.race.finishOrder.indexOf(id) + 1;
    const people = net.spec.entrants.filter((e) => e.playerId >= 0).length;
    if (place > 0 && people >= 2) this.achRaceSummary(place, this.world.cars[id], true);
  }

  /** A clean lap (one that counts for personal records): a medal if it is a personal best under a medal time. */
  private noteMedal(ticks: number): void {
    const s = this.session;
    if (!(s instanceof RaceSession) || isCustomId(s.track.def.id)) return;
    const r = noteMedalLap(this.medals, s.track.def.id, s.spec.league, ticks);
    if (!r.won) return;
    this.banners.push({ title: `${MEDAL_NAMES[r.medal]} MEDAL!`, text: `${s.track.def.name.toUpperCase()} ${formatTime(ticks * DT)}`, color: MEDAL_COLORS[r.medal] });
    playUi(this.audio, 'buy');
    this.ach.feed({ kind: 'medal', track: s.track.def.id, league: leagueOf(s.spec.league), medal: r.medal, totals: medalTotals(this.medals) });
  }

  /** A banner at the top (for looking at them: it unlocks nothing). */
  showBanner(title: string, text: string, color = '#9cff9c'): void {
    this.banners.push({ title, text, color });
  }

  /** Debug tools were used: this race unlocks nothing. */
  spoilAchievements(): void {
    this.achSpoiled = true;
  }

  /** Put a local player's car back on the track. */
  resetCar(id: number | undefined): void {
    if (id === undefined || this.world.race.phase === RacePhase.Countdown) return;
    if (this.replay) this.replay.spoiled = true;
    const car = this.world.cars[id];
    respawnCar(car, this.track, car.trackS);
    resetProgress(car, this.track);
    this.view.snap(id);
    this.flashMessage('RESET');
  }

  private flashMessage(text: string, seconds = 1.6): void {
    this.flash = text;
    this.flashTime = seconds;
  }

  private playerInputs(): LocalPlayerInput[] {
    const n = this.session.playerCars.length;
    const c = this.controls;
    if (n === 2) return [{ keys: c.p1, pad: 0, padKeys: c.pad }, { keys: c.p2, pad: 1, padKeys: c.pad }];
    return [{ keys: c.solo, pad: this.padIndex, padKeys: c.pad }];
  }

  private fixedStep(): void {
    const s = this.session;
    // Online races are stepped by their own clock (see frame()).
    if (!(s instanceof RaceSession)) return;
    const players = this.playerInputs();
    // Debug driving aids would make the recorded race unreproducible.
    if (this.replay && (this.input.overrideTicks > 0 || this.player.aiDriven)) this.replay.spoiled = true;
    if (this.input.overrideTicks > 0 || (this.player.aiDriven && !this.player.finished)) this.achSpoiled = true;
    s.playerCars.forEach((id, p) => this.input.sample(players[p], s.inputs[id], p === 0));
    const counting = !!this.replay && !this.replay.spoiled;
    this.replay?.add(s.inputs[s.playerCars[0]]);
    // The recording stops after 20 minutes: say so rather than stop counting laps silently.
    if (counting && this.replay!.spoiled) this.flashMessage('20 MIN UP - RESTART FOR RECORDS', 6);
    this.view.beforeStep();
    s.step();
    this.lapTape?.sample(this.world.cars[s.playerCars[0]], this.world.tick);
    this.view.afterStep();
    this.handleEvents();
  }

  private handleEvents(): void {
    const w = this.world;
    const ev = w.events;
    const players = this.session.playerCars;
    const me = this.player;
    // Once a race, the first time the car is badly hurt: where to fix it.
    if (!this.pitHinted && this.mode === 'race' && this.session.track.pit && me.damage >= 0.5 && me.wreckTicks === 0) {
      this.pitHinted = true;
      this.flashMessage('BADLY DAMAGED - DRIVE THROUGH THE PIT LANE AT THE START TO REPAIR', 3);
    }
    // Achievements: one person at this screen, offline (online worlds are predicted and rewound).
    const achOn = this.mode === 'race' && !this.netRace && players.length === 1 && !this.achSpoiled;
    for (let k = 0; k < ev.count; k++) {
      const e = ev.list[k];
      if (achOn) this.ach.feed({ kind: 'event', e, w, me: w.cars[players[0]] });
      this.haptics.event(e);
      if ((e.kind === Ev.WallHit || e.kind === Ev.CarHit) && this.audio.ready) {
        const dx = e.x - me.x;
        const dist = Math.hypot(dx, e.z - me.z);
        if (dist < 60) playImpact(this.audio, e.value * (1 - dist / 60), dx / 30, e.kind === Ev.CarHit ? 0.9 : 0.5);
      } else if (e.kind === Ev.Fire || e.kind === Ev.Explosion || e.kind === Ev.Wreck || e.kind === Ev.Turbo) {
        this.weaponEvent(e.kind, e.car, e.other, e.value, e.x, e.z);
      } else if (e.kind === Ev.ShieldBlock && this.mode === 'race' && (players.includes(e.car) || players.includes(e.other))) {
        this.flashMessage(players.includes(e.car) ? 'SHIELD HELD!' : 'BLOCKED BY A SHIELD', 1.2);
      } else if (e.kind === Ev.Respawn) {
        this.view.snap(e.car);
        if (players.includes(e.car) && this.mode === 'race') {
          if (e.value === 1) this.flashMessage('RESET');
          else if (e.value === 3) this.flashMessage('TOO SLOW - INTO THE HOLE!', 2);
          playZap(this.audio);
        }
      } else if (e.kind === Ev.Repair && players.includes(e.car) && this.mode === 'race') {
        playRepair(this.audio);
        this.flashMessage(e.value > 0 ? `PIT REPAIR - DAMAGE ${Math.round(e.value * 100)}%` : 'PIT REPAIR - GOOD AS NEW', 1.2);
      } else if (e.kind === Ev.Lap && players.includes(e.car) && this.mode === 'race') {
        const car = w.cars[e.car];
        const best = car.bestLapTicks === e.value;
        const record = !!this.replay && !this.replay.spoiled && noteLap(this.localRecords, this.recordKey(), e.value);
        if (record && !this.localOnly) this.recordPending = true;
        const lap = this.lapTape?.last ?? null;
        if (record && lap && lap.ticks === e.value) saveMyGhost(this.recordKey(), lap);
        const dayBest = this.dailyRun && !this.replay?.spoiled ? this.dailyLap(e.value) : false;
        if (dayBest && lap && lap.ticks === e.value) saveMyGhost(this.dailyRun!.ghostKey, lap);
        this.timeTrial?.lapDone(e.value, lap, this.dailyRun ? dayBest : record);
        if (!!this.replay && !this.replay.spoiled && !this.achSpoiled) this.noteMedal(e.value);
        if (record) {
          this.flashMessage(`NEW LAP RECORD ${formatTime(e.value * DT)}`, 3);
          playUi(this.audio, 'buy');
          this.crowd?.cheer(0.8, 2);
        } else if (w.race.laps === 0 || car.lap <= w.race.laps) {
          this.flashMessage(`${best ? 'BEST LAP ' : 'LAP '}${(e.value * DT).toFixed(2)}`, 2.2);
          playUi(this.audio, best ? 'buy' : 'select');
          this.crowd?.cheer(this.crowdCloseness(car) * 0.8 + 0.1, 1.6);
        }
      } else if (e.kind === Ev.Eliminated) {
        this.elimEvent(e.car, e.other, e.x, e.z, achOn);
      } else if (e.kind === Ev.Finish && players.includes(e.car)) {
        if (achOn) this.achRaceSummary(e.other, w.cars[e.car], false);
        playFanfare(this.audio, e.other <= 3);
        if (this.replay && !this.replay.spoiled && this.mode === 'race') {
          const car = w.cars[e.car];
          if (noteRace(this.localRecords, this.recordKey(), w.race.laps, car.finishTick - w.race.startTick)) {
            this.recordNote = `NEW BEST RACE TIME ${formatTime((car.finishTick - w.race.startTick) * DT)}`;
          }
          // A record for the world board: first ask who set it (once, like an arcade).
          if (this.localOnly) {
            // Kept on this device only.
          } else if (this.recordPending && !this.online.nameChosen) {
            this.askName = true;
            this.nameMenu.index = 0;
            // Start from an empty field rather than the made-up name.
            this.madeUpName = this.online.name;
            this.online.name = '';
          } else this.sendRecord();
        }
        this.crowd?.cheer(e.other <= 3 ? 1 : 0.5, 3.2);
        if (e.other === 1 && this.mode === 'race') this.fireworks = 6;
      } else if (e.kind === Ev.Land) {
        this.view.effects.landing(e.x, e.z, e.value, w.cars[e.car]);
        const d = Math.hypot(e.x - me.x, e.z - me.z);
        if (d < 50) {
          this.shake = Math.max(this.shake, Math.min(1, e.value / 14) * (1 - d / 50));
          if (this.audio.ready) {
            const car = w.cars[e.car];
            const wet = TYRE_SURFACE[car.surfRear] === TyreSurface.Water;
            if (wet) playSplash(this.audio, Math.min(1, e.value / 10) * (1 - d / 50));
            playLanding(this.audio, e.value * (1 - d / 50), (e.x - me.x) / 30);
          }
        }
      } else if (e.kind === Ev.RaceStart && this.mode === 'race') {
        playStartBeep(this.audio, true);
        this.crowd?.cheer(0.7, 2.6);
      }
    }
    this.driveAudio.events(this.audio, ev, players, this.mode === 'race');
    if (w.elim) this.elimSfx.events(this.audio, ev, players, me);
    this.school?.tick(ev);
    if (achOn) {
      const t = this.achTick;
      t.w = w;
      t.me = w.cars[players[0]];
      t.track = this.session.track;
      this.ach.feed(t);
    }
    crateSounds(this.audio, w, ev, players, this.mode === 'race');
    specialSounds(this.audio, w, ev, players, this.mode === 'race');
    lockBeeps(this.audio, w, players, DT, this.mode === 'race');
    noteCratePickups(ev, w.tick);
    // Taking off from a ramp.
    players.forEach((id, p) => {
      const car = w.cars[id];
      const air = car.airborne > 0;
      if (air && !this.wasAirborne[p] && this.mode === 'race' && Math.hypot(car.vx, car.vz) > 12) playWhoosh(this.audio, 1);
      this.wasAirborne[p] = air;
    });
    // Countdown beeps as the start lights come on.
    if (this.mode === 'race' && w.race.phase === RacePhase.Countdown) {
      const lit = lightsOn(w.tick, w.race.startTick);
      if (lit > this.lastLights) {
        playStartBeep(this.audio, false);
        this.haptics.all(PULSE.light);
      }
      this.lastLights = lit;
    }
  }

  // ------------------------------------------------------------- podium

  /** Start the podium once the results are due, and move on by itself after a few seconds. */
  private updatePodium(dt: number): void {
    const p = this.podium;
    if (p) {
      if (p.time >= PODIUM_SECONDS || !this.showingResults) this.endPodium();
      return;
    }
    if (this.podiumDone || !this.showingResults || this.mode !== 'race' || this.practicing) return;
    this.podiumDone = true;
    const s = this.session;
    const order = standings(this.world).slice(0, 3);
    if (order.length === 0) return;
    const entries: PodiumEntry[] = order.map((id) => ({
      id, name: s.names[id] ?? `CAR ${id + 1}`, color: s.colors[id] ?? '#ffffff', model: s.models[id] ?? -1, local: s.playerCars.includes(id), look: s.looks?.[id],
    }));
    this.podium = new Podium(this.scene, this.track, entries, s.league, false, 0);
    this.view.show(false);
    // Headlights and confetti would bloom into big blobs at this zoom.
    this.podiumBloom = this.renderer.grade.bloom;
    this.renderer.grade.bloom *= 0.3;
    // One view over the whole screen, also in split screen.
    this.renderer.setSplit(false);
    this.camInit[0] = false;
    this.crowd?.cheer(entries.some((e) => e.local) ? 1 : 0.5, 3.5);
  }

  private endPodium(): void {
    if (!this.podium) return;
    this.podium.dispose();
    this.podium = null;
    this.podiumDone = true;
    this.renderer.grade.bloom = this.podiumBloom;
    this.view.show(true);
    // Back to the views of the race (the cars are where they stopped).
    this.renderer.setSplit(this.mode === 'race' && this.session.playerCars.length === 2);
    this.camInit[0] = this.camInit[1] = false;
  }

  private drawPodiumUi(ctx: CanvasRenderingContext2D, W: number, H: number, podium: Podium): void {
    const vp = this.renderer.viewports[0];
    const [kx, ky] = this.renderer.uiPerLow;
    const v = new THREE.Vector3();
    const at = (w: THREE.Vector3): [number, number] => {
      v.copy(w).project(vp.cam.camera);
      return [(vp.x + ((v.x + 1) / 2) * vp.w) * kx, ((1 - v.y) / 2) * vp.h * ky];
    };
    const tags: PodiumTag[] = podium.points.map((l) => {
      const [headX, headY] = at(l.head);
      const [frontX, frontY] = at(l.front);
      return { name: l.entry.name, local: l.entry.local, place: l.place, headX, headY, frontX, frontY };
    });
    // How the people at this screen did (the best of two players).
    const s = this.session;
    const order = standings(this.world);
    let mine = 0;
    let who = 1;
    s.playerCars.forEach((id, i) => {
      const place = order.indexOf(id) + 1;
      if (mine === 0 || place < mine) {
        mine = place;
        who = i + 1;
      }
    });
    drawPodiumUi(ctx, W, H, tags, podium.time, mine, s.playerCars.length, who, podium.entries[0].name, this.touch.enabled);
  }

  /** A local player's car was wrecked, or a local player wrecked a car in view: a slow-motion beat. */
  private wreckBeat(car: number, other: number, dist: number): void {
    const players = this.session.playerCars;
    const w = this.world;
    if (w.race.phase !== RacePhase.Racing) return;
    let p = players.indexOf(car);
    if (p < 0 && dist < 45) p = players.indexOf(other);
    if (p < 0) return;
    this.slowmo.enabled = this.settings.slowMotion !== false;
    // The clock is the server's online, and two people share it in split screen.
    this.slowmo.trigger(p, !this.netRace && players.length === 1);
  }

  /** A car went out of an elimination race: the blast shakes the view, and a local player's race is over. */
  private elimEvent(car: number, place: number, x: number, z: number, achOn: boolean): void {
    const me = this.player;
    const dist = Math.hypot(x - me.x, z - me.z);
    this.shake = Math.max(this.shake, 1.2 * Math.max(0, 1 - dist / 45));
    if (!this.session.playerCars.includes(car) || this.mode !== 'race') return;
    if (achOn) this.achRaceSummary(place, this.world.cars[car], false);
    this.wreckBeat(car, -1, 0);
  }

  /** Sounds and messages for weapons, louder close to the (first) player. */
  private weaponEvent(kind: number, car: number, other: number, value: number, x: number, z: number): void {
    const me = this.player;
    const players = this.session.playerCars;
    const dx = x - me.x;
    const dist = Math.hypot(dx, z - me.z);
    const vol = Math.max(0, 1 - dist / 90);
    const pan = dx / 40;
    const mine = players.includes(car);
    if (kind === Ev.Explosion || kind === Ev.Wreck) {
      const k = kind === Ev.Wreck ? 1.2 : value === 3 ? 0.4 : 0.8;
      this.shake = Math.max(this.shake, k * Math.max(0, 1 - dist / 45));
    }
    if (this.audio.ready && vol > 0) {
      if (kind === Ev.Fire) {
        if (other === ShotKind.Missile) playLaunch(this.audio, vol, pan);
        else if (other === ShotKind.Mine) playMineDrop(this.audio, vol);
      } else if (kind === Ev.Explosion) {
        playExplosion(this.audio, vol, pan, value === 3 ? 0.6 : 1);
      } else if (kind === Ev.Wreck) {
        playExplosion(this.audio, vol, pan, 1.6);
        playDebris(this.audio, vol, pan);
      } else if (kind === Ev.Turbo && mine) {
        // value 1: a catch-up pad rather than a turbo from the stock.
        playTurbo(this.audio, 1, (value === 1 ? CATCH_UP.ticks : WEAPON.turboTicks) * DT);
        if (value === 1) this.flashMessage('CATCH-UP BOOST!', 1);
      }
    }
    if (this.mode !== 'race') return;
    if (kind === Ev.Wreck) this.wreckBeat(car, other, dist);
    if (kind === Ev.Wreck && mine) this.flashMessage('WRECKED!', 2);
    else if (kind === Ev.Explosion && value !== 3 && players.includes(other) && !mine) this.flashMessage(value === 2 ? 'MINED!' : value === 4 ? 'HOMING HIT!' : 'DIRECT HIT!', 1.2);
  }

  // ------------------------------------------------------------- rendering

  private renderFrame(alpha: number, dt: number): void {
    if (this.mode !== 'race' || this.session.playerCars.length === 0) {
      // Attract mode and spectators: follow the leaders, switching cars now and then.
      const order = standings(this.world);
      this.viewCar[0] = order[Math.floor(this.time / 9) % Math.min(3, order.length)];
    } else if (this.world.elim) {
      // Out of an elimination race: watch the leader (or the other player).
      if (spectateCars(this.world, this.session.playerCars, this.viewCar, standings(this.world)[0])) this.camInit[0] = this.camInit[1] = false;
    }
    this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.fireworks > 0 && this.mode === 'race') {
      this.fireworks -= dt;
      const t = this.camTargets[0];
      if (Math.random() < dt * 5) this.view.effects.firework(t.x + (Math.random() - 0.5) * 70, t.z - 8 - Math.random() * 25);
    }
    this.updateBoostPads();
    this.updatePodium(dt);
    this.achOnlineResult();
    const views = this.renderer.viewCount;
    for (let v = 0; v < views; v++) this.updateCamera(v, dt);
    const cam0 = this.renderer.viewports[0].cam;
    if (this.showroom) {
      const vp = this.renderer.viewports[0];
      this.showroom.aim(cam0, vp.w, vp.h);
      this.camTargets[0].copy(this.showroom.center());
      this.showroom.update(dt);
    }
    if (this.podium) {
      const vp = this.renderer.viewports[0];
      this.podium.aim(cam0, vp.w, vp.h);
      this.camTargets[0].copy(this.podium.center());
      this.podium.update(dt, 0.19 / cam0.metersPerPixel, this.mood.particleLight, this.renderer.paletteMode !== PaletteMode.Off);
    }
    this.view.update(alpha, dt, 0.19 / cam0.metersPerPixel, this.renderer.paletteMode !== PaletteMode.Off);
    this.timeTrial?.update(this.world, this.session.playerCars[0], this.lapTape, alpha, dt);
    this.view.particles.light.value = this.mood.particleLight;
    this.weatherLight.update(this.mood, this.view.weather.rain, this.view.weather.snow, dt, { hemi: this.hemi, sun: this.sun, grade: this.renderer.grade, scene: this.scene });
    animTime.value = performance.now() / 1000;
    this.sceneryAnimate?.(animTime.value);
    this.updateAudio();
    this.drawUi(dt);
    for (let v = 0; v < views; v++) {
      this.updateSun(this.camTargets[v]);
      this.view.particles.pxScale.value = 0.19 / this.renderer.viewports[v].cam.metersPerPixel;
      this.renderer.renderView(this.scene, v);
    }
    this.renderer.present();
  }

  /** Follow a car with look-ahead in its direction of travel. */
  private updateCamera(v: number, dt: number): void {
    const vp = this.renderer.viewports[v];
    const cam = vp.cam;
    const idx = Math.min(this.viewCar[v], this.world.cars.length - 1);
    const car = this.world.cars[idx];
    const view = this.view.cars[idx].root.position;
    // Follow camera: turned with the player's car so its nose points up the
    // screen, a little lower and further out than the classic view so you
    // look ahead along the road from behind the car.
    const follow = this.settings.camera === 'follow' && this.mode === 'race' && this.session.playerCars.includes(idx);
    // Zoom: the player's camera height, wider in split screen and behind the car.
    cam.viewHeight = VIEW_HEIGHT * CAM_HEIGHTS[this.settings.camHeight] * (this.renderer.isSplit ? 1.25 : 1) * (follow ? FOLLOW_ZOOM : 1) * this.debugZoom;
    cam.viewHeight *= 1 - 0.1 * this.slowmo.push(v, this.renderer.isSplit);
    cam.follow = follow;
    cam.tilt = (follow ? FOLLOW_TILT : 57) * (Math.PI / 180);
    if (follow) {
      if (!this.camInit[v]) this.camYaw[v] = car.heading;
      let d = car.heading - this.camYaw[v];
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.camYaw[v] += d * (1 - Math.exp(-3.5 * dt));
      cam.yaw = this.camYaw[v];
    }
    const half = cam.footprint(vp.w, vp.h);
    const maxLead = Math.min(half.width, half.depth) * 0.3;
    let lx = car.vx * this.lookAhead.value;
    let lz = car.vz * this.lookAhead.value;
    const ll = Math.hypot(lx, lz);
    if (ll > maxLead) {
      lx *= maxLead / ll;
      lz *= maxLead / ll;
    }
    if (follow) {
      // The car sits low on the screen: more road ahead than behind.
      const lead = half.depth * 0.26;
      lx = Math.sin(cam.yaw) * lead;
      lz = -Math.cos(cam.yaw) * lead;
    }
    const tx = this.debugLook ? this.debugLook.x : view.x + lx;
    const tz = this.debugLook ? this.debugLook.z : view.z + lz;
    const target = this.camTargets[v];
    if (!this.camInit[v]) {
      target.set(tx, view.y, tz);
      this.camInit[v] = true;
    } else {
      const k = 1 - Math.exp(-(this.mode === 'title' ? 3 : 7) * dt);
      target.x += (tx - target.x) * k;
      target.z += (tz - target.z) * k;
      // Up on a bridge: rise with the car (gently, so jumps don't bob the view).
      target.y += (view.y - target.y) * (1 - Math.exp(-2.5 * dt));
    }
    // Explosions and hard landings shake the view (a few pixels, decaying).
    let sx = 0;
    let sz = 0;
    if (this.shake > 0.01 && !this.reducedMotion?.matches) {
      const a = this.shake * this.shake * 0.9;
      sx = Math.sin(this.time * 61) * a;
      sz = Math.cos(this.time * 47) * a;
    }
    cam.update(target.x + sx, target.y, target.z + sz, vp.w, vp.h);
  }

  /** Keep the shadow map centred on the view, snapped to whole shadow texels. */
  private updateSun(target: THREE.Vector3): void {
    const texel = (SHADOW_HALF * 2) / this.sun.shadow.mapSize.x;
    const r = Math.round(target.dot(this.sunRight) / texel) * texel;
    const u = Math.round(target.dot(this.sunUp) / texel) * texel;
    const f = target.dot(this.sunDir);
    const t = this.sun.target.position;
    t.copy(this.sunRight).multiplyScalar(r).addScaledVector(this.sunUp, u).addScaledVector(this.sunDir, f);
    this.sun.position.copy(t).addScaledVector(this.sunDir, 200);
    this.sun.target.updateMatrixWorld();
  }

  /** Stereo position of a player's own sounds (split screen: left/right). */
  private playerPan(p: number): number {
    return this.mode === 'race' && this.session.playerCars.length === 2 ? (p === 0 ? -0.6 : 0.6) : 0;
  }

  /** 0..1: how close a car is to the grandstand by the start line. */
  private crowdCloseness(car: { x: number; z: number }): number {
    const t = this.track;
    return Math.max(0, 1 - Math.hypot(car.x - t.px[0], car.z - t.pz[0]) / 80);
  }

  private updateAudio(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.crowd) return;
    const now = ctx.currentTime;
    const racing = this.mode === 'race' && !this.paused;
    const players = racing ? this.session.playerCars : [];
    const countdown = this.world.race.phase === RacePhase.Countdown;
    this.engines.forEach((engine, p) => {
      const tyres = this.tyres[p];
      const id = players[p];
      if (id === undefined || this.world.cars[id].outOrder > 0) {
        engine.silence(now);
        tyres.silence(now);
        return;
      }
      const car = this.world.cars[id];
      const pan = this.playerPan(p);
      const throttle = this.session.inputs[id].throttle;
      const speed = Math.hypot(car.vx, car.vz);
      const speed01 = speed / this.vTop(this.viewCar[0]);
      // On the grid the engine revs with the throttle.
      const slipDeg = (Math.abs(car.slip) * 180) / Math.PI;
      let slide = 0;
      if ((car.sliding || car.spinTicks > 0) && speed > 5) slide = Math.min(1, (slipDeg - 3) / 22) * Math.min(1, speed / 18);
      if (car.longAccel < -12 && speed > 8) slide = Math.max(slide, 0.55);
      slide = Math.max(0, slide);
      engine.update(countdown ? throttle * 0.6 : speed01, throttle, 1, pan, now, this.slowmo.pitch, car.turboTicks > 0, slide);
      tyres.update(slide, Math.min(1, speed01), TYRE_SURFACE[car.surfRear] ?? TyreSurface.Paved, car.airborne > 0, now);
    });
    this.driveAudio.update(this.audio, this.world, players, this.vTop(this.viewCar[0]), now);
    // The nearest opponents: quieter engines with stereo position and doppler.
    const me = players.length ? this.world.cars[players[0]] : null;
    const near: { car: CarState; d: number }[] = [];
    if (me) {
      for (const car of this.world.cars) {
        if (players.includes(car.id) || car.wreckTicks > 0) continue;
        const d = Math.hypot(car.x - me.x, car.z - me.z);
        if (d < FAR_RANGE) near.push({ car, d });
      }
      near.sort((a, b) => a.d - b.d);
    }
    this.farEngines.forEach((engine, i) => {
      const n = near[i];
      if (!n || !me) {
        engine.silence(now);
        return;
      }
      const { car, d } = n;
      const dx = car.x - me.x;
      const dz = car.z - me.z;
      // Closing speed along the line between the cars (positive = approaching).
      const closing = d > 0.5 ? ((me.vx - car.vx) * dx + (me.vz - car.vz) * dz) / d : 0;
      const doppler = Math.max(0.8, Math.min(1.25, 343 / (343 - closing * 1.6)));
      const fall = 1 - d / FAR_RANGE;
      const throttle = this.session.inputs[car.id]?.throttle ?? 1;
      const speed01 = Math.hypot(car.vx, car.vz) / this.vTop(car.id);
      // On the grid: a slow blip of the throttle, different for each car.
      const grid = 0.08 + 0.08 * (0.5 + 0.5 * Math.sin(this.time * 2.3 + car.id * 1.7));
      engine.update(countdown ? grid : speed01, countdown ? 0.3 : throttle, fall * fall * 0.8, dx / 25, now, doppler * this.slowmo.pitch);
    });
    this.crowd.update(me ? this.crowdCloseness(me) : 0, now);
    this.elimSfx.update(this.audio, this.world, players, racing && !this.showingResults, now);
    this.rainSound ??= new RainSound(this.audio);
    this.rainSound.update(this.mode === 'race' ? this.view.weather.rain : 0, this.view.weather.snow, this.weatherLight.thunder, now);
    this.weatherLight.thunder = 0;
  }

  /** 44 points in the game's low-resolution UI coordinates. */
  private get touchTarget(): number {
    return Math.ceil(44 * devicePixelRatio / this.renderer.uiScale);
  }

  private drawUi(dt: number): void {
    const ui = this.renderer.ui;
    const ctx = ui.begin();
    const W = ui.w;
    const H = ui.h;
    const menu = this.activeMenu;
    if (IOS && menu) menu.minRowHeight = this.touchTarget;
    // A new build is out (or the server said so): put the update first on the title menu.
    if (this.online.conn.outdated) this.update.available = true;
    if (this.update.available && !this.updateOffered) {
      this.updateOffered = true;
      this.titleMenu.items = this.buildTitleItems();
      this.titleMenu.index = 0;
    }
    if (this.mode === 'title') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(0, 0, W, H);
      // Short screens (phones): a smaller logo rather than a scrolling menu.
      const bottom = H - (this.touch.enabled ? 20 : 30);
      const logoTop = Math.round(H * 0.08);
      let lw = logoWidth(W, H);
      const step = textWidth('MEGACARS', 1);
      while (lw > step * 4 && logoBottom(logoTop, lw) + 14 + this.titleMenu.items.length * (LINE_H + 4) > bottom) lw -= step;
      const top = drawLogo(ctx, W / 2, logoTop, lw, this.time);
      this.titleMenu.draw(ctx, W / 2, top + 14, fitScale(this.titleMenu, top + 14, bottom), dt, true, bottom);
      const c = this.controls;
      // Centred between the credit on the right and the same margin on the left.
      const room = W - 2 * (textWidth('BY FREDRIK IDRÉUS') + 16);
      const help = this.settings.players === 2
        ? [`P1: ${driveKeys(c.p1)} ${keysLabel(c.p1, 'drift')} DRIFT`, `P2: ${driveKeys(c.p2)} ${keysLabel(c.p2, 'drift')} DRIFT`, 'OR GAMEPADS']
        : [`${driveKeys(c.solo)} DRIVE`, `${keysLabel(c.solo, 'drift')} DRIFT`, `${keysLabel(c.solo, 'fireFront')} MISSILE`, `${keysLabel(c.solo, 'fireRear')} MINE`, `${keysLabel(c.solo, 'turbo')} TURBO`, `${keysLabel(c.solo, 'special')} ITEM`];
      if (this.touch.enabled) {
        drawText(ctx, fitLine([IOS ? 'TAP TO CHOOSE   SWIPE TO SCROLL' : 'TAP TO CHOOSE', 'TAP THE LEFT / RIGHT END OF A SETTING TO CHANGE IT'], room), W / 2, H - 11, { align: 'center', color: '#8090a8' });
      } else {
        drawText(ctx, fitLine(help, room), W / 2, H - 22, { align: 'center', color: '#c8d0dc' });
        drawText(ctx, fitLine(['ENTER SELECT', '←→ CHANGE', 'M TIME OF DAY', '3 CRT', '4 COLOURS', '5 SOUND'], room), W / 2, H - 11, { align: 'center', color: '#8090a8' });
      }
      this.drawSoundButton(ctx, W);
      drawText(ctx, `V${VERSION}`, W - 4, H - 11, { align: 'right', color: '#5a6478' });
      drawText(ctx, 'BY FREDRIK IDRÉUS', W - 4, H - 22, { align: 'right', color: '#5a6478' });
      if (this.update.available && Math.sin(this.time * 4) > -0.2) {
        drawText(ctx, 'A NEW VERSION IS OUT - CHOOSE UPDATE NOW', W - 4, H - 33, { align: 'right', color: '#9cff9c' });
      }
    } else if (this.mode === 'online') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, W, H);
      const top = drawLogo(ctx, W / 2, Math.round(H * 0.08), logoWidth(W, H), this.time);
      drawText(ctx, 'PLAY ONLINE', W / 2, top, { scale: 2, color: '#ffffff', align: 'center' });
      this.onlineMenu.draw(ctx, W / 2, top + 30, fitScale(this.onlineMenu, top + 30, H - 40), dt, true, H - 40);
      const st = connText(this.online.state, this.online.conn.rtt);
      drawText(ctx, st.text, W / 2, H - 34, { align: 'center', color: st.color });
      drawText(ctx, 'QUICK MATCH FINDS A PUBLIC ROOM - OR MAKE A PRIVATE ONE AND SEND THE CODE TO FRIENDS', W / 2, H - 22, { align: 'center', color: '#c8d0dc' });
      drawText(ctx, 'ENTER SELECT   TYPE TO EDIT   ESC BACK', W / 2, H - 11, { align: 'center', color: '#8090a8' });
    } else if (this.mode === 'rooms') {
      // Refresh the list every 3 s; keep the selection on the same row.
      this.roomsPoll -= dt;
      if (this.roomsPoll <= 0) {
        this.roomsPoll = 3;
        this.online.list();
      }
      const idx = this.roomsMenu.index;
      this.roomsMenu.items = this.roomItems();
      this.roomsMenu.index = Math.min(idx, this.roomsMenu.items.length - 1);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, W, H);
      const top = Math.round(H * 0.06);
      drawText(ctx, 'PUBLIC ROOMS', W / 2, top, { scale: 2, color: '#ffd84a', align: 'center' });
      this.roomsMenu.draw(ctx, W / 2, top + 30, fitScale(this.roomsMenu, top + 30, H - 30), dt, true, H - 30);
      drawText(ctx, 'WAITING ROOMS START WHEN EVERYBODY IS READY - RACING ROOMS: WATCH, THEN JOIN THE NEXT RACE', W / 2, H - 22, { color: '#c8d0dc', align: 'center' });
      drawText(ctx, 'ENTER JOIN   ESC BACK', W / 2, H - 11, { color: '#8090a8', align: 'center' });
    } else if (this.mode === 'cup') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, W, H);
      const top = drawLogo(ctx, W / 2, Math.round(H * 0.08), logoWidth(W, H), this.time);
      drawText(ctx, 'CHAMPIONSHIP', W / 2, top, { scale: 2, color: '#ffffff', align: 'center' });
      const names = TRACK_LIST.map((t) => t.name.toUpperCase()).join(', ');
      drawText(ctx, `${TRACK_LIST.length} RACES: ${names}`, W / 2, top + 22, { color: '#9fd8ff', align: 'center' });
      drawText(ctx, 'WIN PRIZE MONEY AND POINTS - UPGRADE YOUR CAR BETWEEN RACES', W / 2, top + 34, { color: '#c8d0dc', align: 'center' });
      this.cupMenu.draw(ctx, W / 2, top + 56, fitScale(this.cupMenu, top + 56, H - 30), dt, true, H - 30);
      drawText(ctx, 'A NEW CHAMPIONSHIP USES THE SETTINGS ABOVE', W / 2, H - 11, { color: '#8090a8', align: 'center' });
    } else if (this.mode === 'career') {
      this.drawCareer(ctx, W, H, dt);
    } else if (this.mode === 'page' && this.pages[this.pages.length - 1]?.draw) {
      this.pages[this.pages.length - 1].draw!(ctx, W, H, dt);
    } else if (this.mode === 'page' && this.pages.length) {
      const page = this.pages[this.pages.length - 1];
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, W, H);
      const top = Math.round(H * 0.1);
      // Where we are: OPTIONS > SOUND & MUSIC.
      if (this.pages.length > 1) drawText(ctx, this.pages.slice(0, -1).map((p) => p.title).join(' > '), W / 2, top - 14, { color: '#8090a8', align: 'center' });
      drawText(ctx, page.title, W / 2, top, { scale: 2, color: '#ffd84a', align: 'center' });
      page.menu.draw(ctx, W / 2, top + 30, fitScale(page.menu, top + 30, H - 30), dt, true, H - 30);
      drawText(ctx, page.hint ?? (IOS ? 'TAP TO SELECT   SWIPE TO SCROLL' : 'ENTER SELECT   ←→ CHANGE   ESC BACK'), W / 2, H - 11, { color: '#8090a8', align: 'center' });
    } else if (this.mode === 'setup') {
      this.drawSetup(ctx, W, H, dt);
    } else if (this.mode === 'help') {
      this.helpPages = drawHelp(ctx, W, H, this.controls, this.touch.enabled, this.helpPage, this.touch.steerMode);
    } else if (this.mode === 'records') {
      this.recordsScreen.draw(ctx, W, H);
    } else if (this.mode === 'achievements') {
      this.achievementsScreen.draw(ctx, W, H);
    } else if (this.mode === 'paints') {
      this.paintShop.draw(ctx, W, H);
    } else if (this.mode === 'controls') {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, W, H);
      this.controlsScreen.draw(ctx, W, H, Math.round(H * 0.06), dt);
    } else if (this.mode === 'credits') {
      drawCredits(ctx, W, H, this.time);
    } else if (this.mode === 'seasonEnd' && this.career?.last) {
      drawSeasonEnd(ctx, W, H, this.career, this.time, this.touch.enabled);
      if (Math.random() < dt * 4 && (this.career.last.outcome === 'champion' || this.career.last.outcome === 'defended' || this.career.last.outcome === 'promoted')) {
        const t = this.camTargets[0];
        this.view.effects.firework(t.x + (Math.random() - 0.5) * 70, t.z - 8 - Math.random() * 25);
      }
    } else if (this.mode === 'shop' && this.shop) {
      this.shop.draw(ctx, W, H, dt);
    } else if (this.mode === 'standings' && this.cup) {
      const cup = this.cup;
      const over = isOver(cup);
      const head = this.career ? `DIVISION ${this.career.division}` : 'CHAMPIONSHIP';
      const title = over ? `${leader(cup).name === 'YOU' ? 'YOU WIN' : `${leader(cup).name} WINS`} ${head}!` : head;
      const sub = over ? 'FINAL STANDINGS' : `AFTER RACE ${cup.race} OF ${cup.tracks.length}${this.career ? ` - SEASON ${this.career.season}` : ''}`;
      drawStandings(ctx, W, H, title, sub, standingsRows(cup), this.time, this.touch.enabled ? (over ? 'TAP TO CONTINUE' : 'TAP FOR THE SHOP') : over ? 'PRESS ENTER' : 'PRESS ENTER FOR THE SHOP', rivalLine(cup));
    } else if (this.mode === 'lobby' && this.online.room) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, W, H);
      const top = drawLobby(ctx, W, H, this.online.room, this.online.me, this.time, this.raceSummary(this.online.room));
      // How to drive, readable while waiting for the start.
      // (Not on small phones, where the room menu needs the space; the race shows the keys at its start.)
      const help = H < 300 ? [] : this.controlsHelp(this.online.room.config.weapons !== false);
      const helpTop = H - 26 - help.length * 10;
      if (help.length) {
        const helpW = Math.max(...help.map((l) => textWidth(l))) + 12;
        ctx.fillStyle = 'rgba(8,10,24,0.72)';
        ctx.fillRect(Math.round(W / 2 - helpW / 2), helpTop - 4, Math.round(helpW), help.length * 10 + 2);
        help.forEach((line, i) => drawText(ctx, line, W / 2, helpTop + i * 10, { align: 'center', color: '#ffd84a' }));
      }
      const bottom = helpTop - 6;
      this.lobbyMenu.draw(ctx, W / 2, top, fitScale(this.lobbyMenu, top, bottom), dt, true, bottom);
      const st = connText(this.online.state, this.online.conn.rtt);
      drawText(ctx, st.text, 6, H - 11, { color: st.color });
      const pubRoom = !!this.online.room.config.public;
      const hint = pubRoom
        ? this.online.isHost
          ? 'YOU PICK THE RACE - IT STARTS BY ITSELF WHEN EVERYBODY IS READY'
          : 'MARK YOURSELF READY - THE RACE STARTS WHEN EVERYBODY IS'
        : this.online.isHost ? 'YOU ARE THE HOST: PICK THE RACE AND START WHEN EVERYONE IS READY' : 'MARK YOURSELF READY - THE HOST STARTS THE RACE';
      drawText(ctx, hint, W / 2, H - 22, { align: 'center', color: '#c8d0dc' });
    } else if (this.mode === 'race') {
      this.drawRaceUi(ctx, W, H);
    }
    if (this.songToast > 0 && this.music.nowPlaying && !this.silentHere) {
      this.songToast -= dt;
      // On the title screen the bottom right holds the version and credit.
      const y = this.mode === 'title' ? H - (this.update.available ? 44 : 33) : H - 22;
      drawText(ctx, `♪ ${this.music.nowPlaying}`, W - 6, y, { color: '#9fd8ff', align: 'right' });
    }
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      drawText(ctx, this.flash, W / 2, Math.round(H * 0.18), { scale: textWidth(this.flash, 2) <= W * 0.6 ? 2 : 1, color: '#ffd84a', align: 'center' });
    }
    if (this.params.debug) {
      const c = this.online.conn;
      const n = this.netRace?.net;
      const sync = n ? ` LEAD ${n.predictor.lead} RESIM ${n.predictor.lastResim} RATE ${n.rate.toFixed(2)}` : '';
      const rtt = (c.rtt >= 0 ? ` RTT ${c.rtt.toFixed(0)}MS` : '') + sync;
      drawText(ctx, `${this.fps.toFixed(0)} FPS ${this.renderer.lowW}X${this.renderer.lowH} X${this.renderer.scale}${rtt}`, W - 4, H - 10, {
        color: '#9cff9c', align: 'right',
      });
    }
    this.banners.update(dt);
    this.banners.draw(ctx, W, Math.max(150, W - 250));
    this.drawTouchExtras(ctx, W, H);
    if (this.iosMenu) {
      const sound = this.mode === 'title' ? this.soundButton : null;
      this.iosMenu.update(menu, W, H, this.backRect, sound, this.audio.muted.menu);
    }
    ui.end();
  }

  /** BACK button on menu screens and the "turn your phone" notice. */
  private drawTouchExtras(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    this.backRect = null;
    if (!this.touch.enabled) return;
    const backModes: Mode[] = ['setup', 'page', 'online', 'rooms', 'cup', 'shop', 'controls', 'help', 'records', 'achievements', 'paints', 'credits', 'career'];
    if (backModes.includes(this.mode) && !(this.mode === 'controls' && this.controlsScreen.capturing)) {
      const r = { x: 4, y: 4, w: 52, h: 20 };
      ctx.fillStyle = 'rgba(10,12,26,0.75)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = '#ffd84a';
      ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
      drawText(ctx, '← BACK', r.x + r.w / 2, r.y + 6, { color: '#ffffff', align: 'center' });
      this.backRect = IOS ? { ...r, h: this.touchTarget } : r;
    }
    if (H > W) {
      ctx.fillStyle = 'rgba(6,8,20,0.92)';
      ctx.fillRect(0, 0, W, H);
      drawText(ctx, 'TURN YOUR', W / 2, H * 0.4, { scale: 2, color: '#ffd84a', align: 'center' });
      drawText(ctx, 'PHONE SIDEWAYS', W / 2, H * 0.4 + 20, { scale: 2, color: '#ffd84a', align: 'center' });
      drawText(ctx, '↻', W / 2, H * 0.4 + 46, { scale: 4, color: '#ffffff', align: 'center' });
    }
  }

  private drawRaceUi(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    if (this.podium) {
      this.drawPodiumUi(ctx, W, H, this.podium);
      return;
    }
    const s = this.session;
    const w = s.world;
    const split = this.renderer.isSplit;
    const [kx] = this.renderer.uiPerLow;
    // The school's band takes the top of the screen: the HUD moves down below it.
    const bar = this.school ? SCHOOL_BAR : 0;
    ctx.save();
    ctx.translate(0, bar);
    // Split screen: the minimap sits at the bottom of the divide, so player 2's HUD starts right of it.
    const mw = Math.round(Math.min(split ? 80 : 110, W * (split ? 0.14 : 0.2)));
    const mh = Math.round(mw * 0.75);
    for (let p = 0; p < s.playerCars.length; p++) {
      const vp = this.renderer.viewports[split ? p : 0];
      const pad = split && p === 1 ? Math.round(mw / 2) + 2 : 0;
      drawPlayerHud(ctx, { x: Math.round(vp.x * kx) + pad, w: Math.round(vp.w * kx) - pad, h: H - bar }, w, s.playerCars[p], split ? `P${p + 1}` : null, p === 0 && this.touch.enabled && !split, this.dailyRun ? 'DAILY CHALLENGE' : this.timeTrial ? 'TIME TRIAL' : this.school ? 'SCHOOL' : undefined);
      if (!this.showingResults) drawLockWarning(ctx, Math.round(vp.x * kx), Math.round(vp.w * kx), H, w, s.playerCars[p], vp.cam.follow ? vp.cam.yaw : 0);
    }
    ctx.restore();
    if (!this.showingResults) this.timeTrial?.draw(ctx, W, H);
    // Under the lap times (the speed is there on touch screens).
    if (!this.showingResults) this.dailyRun?.draw(ctx, 6, this.touch.enabled ? 86 : 76);
    if (this.school && !this.paused && (!this.school.finished || this.school.result)) this.school.draw(ctx, W, H);
    if (split) {
      ctx.fillStyle = '#000';
      ctx.fillRect(Math.round(this.renderer.viewports[1].x * kx) - 2, 0, 2, H);
    }
    // Room for the touch pause button in the corner.
    const mx = split ? Math.round(W / 2 - mw / 2) : W - mw - 8 - (this.touch.enabled ? 30 : 0);
    const my = split ? H - mh - 8 : 8 + bar;
    const rival = s instanceof RaceSession && this.cupRace ? rivalCar(s.spec.entrants) : -1;
    this.minimap.draw(ctx, s.track, w, s.colors, s.playerCars, mx, my, mw, mh, rival);
    if (rival >= 0) this.drawRivalTag(ctx, rival);
    if (!this.showingResults) drawWeatherCue(ctx, W, H, mx + mw / 2, split ? my - 13 : my + mh + (this.netRace ? 16 : 4), w, this.view.weather.snow, this.touch.enabled && !split ? W - Math.round(48 * Math.max(0.75, Math.min(1.4, H / 360))) - 4 : W - 4);
    drawCountdown(ctx, W, w);
    if (this.touch.enabled && !split) {
      const me = w.cars[s.playerCars[0]];
      this.touch.arrange(W, H, !!w.race.weapons);
      this.touch.highlight = this.school?.highlight() ?? [];
      if (this.touch.visible) this.touch.draw(ctx, { missiles: me.missiles, mines: me.mines, turbos: me.turbos, special: me.special }, !!w.race.weapons);
      if (this.firstRace && !this.school && w.tick < w.race.startTick + 60 * 12) {
        const gas = { thumb: 'IT GASSES WHILE YOUR THUMB IS DOWN', always: 'THE CAR ACCELERATES BY ITSELF', button: 'HOLD GAS' }[this.touch.gasMode];
        const how = {
          point: 'PUSH YOUR LEFT THUMB WHERE YOU WANT TO GO',
          slide: 'DRAG YOUR LEFT THUMB TO STEER',
          buttons: 'STEER WITH THE ARROWS',
          sides: 'HOLD THE LEFT OR RIGHT HALF TO STEER',
        }[this.touch.steerMode];
        // One line if it fits, else the steering and the gas on lines of their own;
        // above the steering pad's own label (on a short screen it reaches up to here).
        const lines = textWidth(`${how} - ${gas}`) <= W - 8 ? [`${how} - ${gas}`] : [how, gas];
        lines.push('HOLD DRIFT WHILE TURNING TO SLIDE');
        const hy = Math.min(Math.round(H * 0.62), H - Math.round(H * 0.24) - 54 - 4 - lines.length * 11);
        lines.forEach((l, k) => drawText(ctx, l, W / 2, hy + k * 11, { color: '#ffd84a', align: 'center' }));
      }
    } else if (this.firstRace && !this.school && w.tick < w.race.startTick + 60 * 15) {
      // Above the weapons panel and the special slot when weapons are on; in
      // split screen each player's keys in their own half.
      const hintY = H - (w.race.weapons ? 100 : 36);
      const c = this.controls;
      const binds = split ? [c.p1, c.p2] : [c.solo];
      binds.forEach((b, p) => {
        const vp = this.renderer.viewports[p];
        const cx = Math.round((vp.x + vp.w / 2) * kx);
        const room = Math.round(vp.w * kx) - 8;
        const drift = `DRIFT: HOLD ${keysLabel(b, 'drift')} WHILE TURNING`;
        drawText(ctx, textWidth(`${drift} (OR LIFT OFF + GAS AGAIN)`) <= room ? `${drift} (OR LIFT OFF + GAS AGAIN)` : drift, cx, hintY, { color: '#ffd84a', align: 'center' });
        if (w.race.weapons) {
          const keys = fitLine([`${keysLabel(b, 'fireFront')} MISSILE`, `${keysLabel(b, 'fireRear')} MINE`, `${keysLabel(b, 'turbo')} TURBO`, `${keysLabel(b, 'special')} ITEM`], room - textWidth('WEAPONS: '));
          drawText(ctx, `WEAPONS: ${keys}`, cx, hintY - 11, { color: '#ffd84a', align: 'center' });
        }
      });
    }
    drawElimNews(ctx, W, H, w, s.names, s.playerCars, split);
    this.elimSkipRect = drawElimWatching(ctx, W, H, w, s.playerCars, !!this.netRace, this.touch.enabled);
    if (this.showTelemetry && s.playerCars.length) this.drawTelemetry(ctx, 8, 92);
    if (this.netRace) this.drawOnlineRaceUi(ctx, W, H);
    if (this.showingResults) {
      this.firstRace = false;
      drawResults(ctx, W, H, w, s.names, s.colors, s.playerCars, this.time, this.touch.enabled);
      if (this.askName) {
        // Below the results table, on a band of its own.
        const k = H >= 360 ? 2 : 1;
        const y = Math.round(H * 0.6);
        ctx.fillStyle = 'rgba(8,10,24,0.9)';
        ctx.fillRect(0, y - 8, W, 34 + k * 30);
        drawText(ctx, 'NEW LAP RECORD! YOUR NAME FOR THE WORLD TOP 10:', W / 2, y, { color: '#ffd84a', align: 'center' });
        this.nameMenu.draw(ctx, W / 2, y + 18, k, 1 / 60, false, H - 20);
        drawText(ctx, this.touch.enabled ? 'TAP THE NAME TO TYPE' : 'TYPE YOUR NAME   ENTER SEND   ESC SKIP', W / 2, H - 14, { color: '#8090a8', align: 'center' });
      } else if (this.recordNote) drawText(ctx, this.recordNote, W / 2, H - 34, { scale: 2, color: '#ffd84a', align: 'center' });
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      // A lesson's line above the title stays below the banners at the top.
      const py = Math.max(Math.round(H * (H < 320 ? 0.12 : 0.3)), this.school?.finished ? 48 : 0);
      const title = this.school?.finished ? (this.school.skipped ? 'SKIPPED' : this.schoolSave.done && allDone(this.schoolSave, this.school.lessons.map((l) => l.id)) ? 'SCHOOL COMPLETE' : 'LESSON COMPLETE') : 'PAUSED';
      drawText(ctx, title, W / 2, py, { scale: H < 320 ? 3 : 4, color: '#ffd84a', align: 'center' });
      if (this.school?.finished) {
        const all = allDone(this.schoolSave, this.school.lessons.map((l) => l.id));
        drawText(ctx, all ? 'YOU EARNED THE L-PLATE PAINT AND LICENSED TO DRIFT' : this.school.skipped ? this.school.lesson.name : `LESSON ${this.school.index + 1} OF ${this.school.lessons.length}: ${this.school.lesson.name}`, W / 2, Math.max(2, py - 12), { color: '#9cff9c', align: 'center' });
      }
      const my = py + (H < 320 ? 32 : 44);
      this.syncPauseMenu();
      const menu = this.pauseSub ?? this.pauseMenu;
      menu.draw(ctx, W / 2, my, fitScale(menu, my, H - 8), 0, true, H - 8);
    }
  }

  /** Career hub: where you stand, what you drive, continue or start over. */
  /** Single race: settings on the left, the chosen track's outline and facts on the right. */
  private drawSetup(ctx: CanvasRenderingContext2D, W: number, H: number, dt: number): void {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, W, H);
    const top = Math.round(H * 0.08);
    const wide = W >= 420;
    const mx = wide ? Math.round(W * 0.36) : W / 2;
    drawText(ctx, 'SINGLE RACE', mx, top, { scale: 2, color: '#ffd84a', align: 'center' });
    this.setupMenu.draw(ctx, mx, top + 28, fitScale(this.setupMenu, top + 28, H - 24), dt, true, H - 24);
    if (wide) this.drawTrackCard(ctx, Math.round(W * (IOS ? 0.79 : 0.7)), top + 20, Math.min(170, Math.round(W * 0.26)), this.track);
    drawText(ctx, IOS ? 'TAP LEFT OR RIGHT TO CHANGE   SWIPE TO SCROLL' : 'ENTER SELECT   ←→ CHANGE   ESC BACK', W / 2, H - 11, { color: '#8090a8', align: 'center' });
  }

  /** A track's outline with its name, length and look (centred at cx). */
  private drawTrackCard(ctx: CanvasRenderingContext2D, cx: number, top: number, w: number, track: Track): void {
    const h = Math.round(w * 0.8);
    const x0 = Math.round(cx - w / 2);
    ctx.fillStyle = 'rgba(8,10,24,0.72)';
    ctx.fillRect(x0, top - 6, w, h + 63);
    ctx.fillStyle = '#ffd84a';
    ctx.fillRect(x0, top - 6, w, 1);
    const b = track.bounds;
    const k = Math.min((w - 16) / (b.maxX - b.minX), (h - 16) / (b.maxZ - b.minZ));
    const ox = cx - ((b.minX + b.maxX) / 2) * k;
    const oz = top + h / 2 - ((b.minZ + b.maxZ) / 2) * k;
    ctx.strokeStyle = '#c8d0dc';
    ctx.lineWidth = Math.max(2, Math.round(track.def.width * k));
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= track.n; i += 4) {
      const j = i % track.n;
      const x = ox + track.px[j] * k;
      const z = oz + track.pz[j] * k;
      if (i === 0) ctx.moveTo(x, z);
      else ctx.lineTo(x, z);
    }
    ctx.closePath();
    ctx.stroke();
    // The start line.
    ctx.fillStyle = '#ffd84a';
    ctx.fillRect(Math.round(ox + track.px[0] * k) - 2, Math.round(oz + track.pz[0] * k) - 2, 4, 4);
    let y = top + h + 2;
    drawText(ctx, track.def.name.toUpperCase(), cx, y, { color: '#ffffff', align: 'center' });
    y += 11;
    drawText(ctx, `${(track.length / 1000).toFixed(2)} KM   ${track.def.theme.toUpperCase()}`, cx, y, { color: '#9fd8ff', align: 'center' });
    y += 11;
    const best = this.localRecords[boardKey(track.def.id, this.settings.league)]?.lap ?? 0;
    drawText(ctx, best ? `YOUR BEST LAP ${formatTime(best * DT)}` : 'NO LAP TIME YET', cx, y, { color: '#8090a8', align: 'center' });
    // The medal won, and what the next one takes.
    const times = medalTimes(track.def.id, this.settings.league);
    if (times) {
      const got = this.medals[boardKey(track.def.id, this.settings.league)]?.medal ?? 0;
      const targets = [times.bronze, times.silver, times.gold];
      const text = got < 3 ? `${got ? `${MEDAL_NAMES[got]} - ` : ''}${MEDAL_NAMES[got + 1]} AT ${formatTime(targets[got] * DT)}` : 'GOLD MEDAL!';
      drawText(ctx, text, cx, y + 11, { color: MEDAL_COLORS[got || 1], align: 'center' });
    }
  }

  private drawCareer(ctx: CanvasRenderingContext2D, W: number, H: number, dt: number): void {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, W, H);
    const top = drawLogo(ctx, W / 2, Math.round(H * 0.06), Math.min(W - 40, 380), this.time);
    drawText(ctx, 'CAREER', W / 2, top, { scale: 2, color: '#ffffff', align: 'center' });
    let y = top + 24;
    const c = this.career ?? loadCareer();
    if (c) {
      const p = humanDrivers(c.cup)[0].profile;
      const stars = '■'.repeat(DIVISIONS - c.division + 1) + '□'.repeat(c.division - 1);
      drawText(ctx, `DIVISION ${c.division} ${stars}   SEASON ${c.season}   TITLES ${c.titles}`, W / 2, y, { color: '#ffd84a', align: 'center' });
      y += 12;
      drawText(ctx, `$${p.money}   ${modelOf(p.car).name}   ENGINE ${p.engine} TYRES ${p.tyres} ARMOUR ${p.armour}   ${p.points} PTS`, W / 2, y, { color: '#9cff9c', align: 'center' });
      const rl = rivalLine(c.cup, true);
      if (rl) {
        y += 12;
        drawText(ctx, rl, W / 2, y, { color: '#ff9a8a', align: 'center' });
        if (c.cup.race > 0) {
          y += 10;
          drawText(ctx, `HEAD TO HEAD ${duelText(c.cup)}`, W / 2, y, { color: '#c8d0dc', align: 'center' });
        }
      }
    } else {
      drawText(ctx, 'START IN DIVISION 3 - TOP 3 OF A SEASON MOVES YOU UP', W / 2, y, { color: '#9fd8ff', align: 'center' });
      y += 12;
      drawText(ctx, 'WIN DIVISION 1 TO BECOME MEGACARS CHAMPION', W / 2, y, { color: '#9fd8ff', align: 'center' });
    }
    y += 22;
    this.careerMenu.draw(ctx, W / 2, y, fitScale(this.careerMenu, y, H - 24), dt, true, H - 24);
    drawText(ctx, 'MONEY, UPGRADES AND YOUR CAR STAY WITH YOU FROM SEASON TO SEASON', W / 2, H - 14, { color: '#8090a8', align: 'center' });
  }

  /** "RIVAL" over the career rival's car (P1's view). */
  private drawRivalTag(ctx: CanvasRenderingContext2D, car: number): void {
    const vp = this.renderer.viewports[0];
    const view = this.view.cars[car];
    if (!view || this.world.cars[car].finished) return;
    const p = this.tagPos;
    p.copy(view.root.position);
    p.y += 2.4;
    p.project(vp.cam.camera);
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1) return;
    const [kx, ky] = this.renderer.uiPerLow;
    const x = (vp.x + ((p.x + 1) / 2) * vp.w) * kx;
    const y = ((1 - p.y) / 2) * vp.h * ky - 10;
    drawText(ctx, `RIVAL ${this.session.names[car]}`, x, y, { align: 'center', color: '#ff6b5e' });
    drawText(ctx, '▼', x, y + 8, { align: 'center', color: '#ff6b5e' });
  }

  /** Name tags over other people's cars, ping, connection trouble. */
  private drawOnlineRaceUi(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const net = this.netRace!.net;
    const vp = this.renderer.viewports[0];
    const p = this.tagPos;
    net.spec.entrants.forEach((e, i) => {
      if (e.playerId < 0 || e.playerId === this.online.me) return;
      p.copy(this.view.cars[i].root.position);
      p.y += 2.4;
      p.project(vp.cam.camera);
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return;
      const [kx, ky] = this.renderer.uiPerLow;
      const x = (vp.x + ((p.x + 1) / 2) * vp.w) * kx;
      const y = ((1 - p.y) / 2) * vp.h * ky - 10;
      drawText(ctx, e.name, x, y, { align: 'center', color: e.color });
    });
    const conn = this.online.conn;
    if (conn.state !== 'open') {
      const st = connText(conn.state, conn.rtt);
      drawText(ctx, st.text, W / 2, Math.round(H * 0.4), { scale: 2, color: st.color, align: 'center' });
    } else if (conn.rtt >= 0) {
      // Under the minimap (same layout as drawRaceUi).
      const mh = Math.round(Math.round(Math.min(110, W * 0.2)) * 0.75);
      // Touch: left of the RESET button.
      const right = this.touch.enabled ? W - Math.round(48 * Math.max(0.75, Math.min(1.4, H / 360))) - 4 : W - 8;
      drawText(ctx, `PING ${Math.round(conn.rtt)}`, right, 8 + mh + 4, { color: pingColor(conn.rtt), align: 'right' });
    }
    if (net.spectating && !this.showingResults) {
      drawText(ctx, 'WATCHING - YOU JOIN THE NEXT RACE', W / 2, H - 24, { color: '#ffd84a', align: 'center' });
    }
    if (this.showTelemetry) this.drawNetStats(ctx, W - 132, 8 + Math.round(Math.round(Math.min(110, W * 0.2)) * 0.75) + 16);
  }

  /** Key 2 online: how the connection is doing (for chasing jumpy cars). */
  private drawNetStats(ctx: CanvasRenderingContext2D, x: number, top: number): void {
    const net = this.netRace!.net;
    const s = net.stats;
    const lead = net.predictor.lead;
    let y = top;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 4, y - 3, 128, 84);
    const row = (label: string, value: string, bad = false) => {
      drawText(ctx, label, x, y, { color: '#9aa4b8' });
      drawText(ctx, value, x + 120, y, { color: bad ? '#ff6a5a' : '#ffffff', align: 'right' });
      y += 9;
    };
    row('FPS', `${Math.round(this.fps)}`, this.fps < 40);
    row('PING MS', `${Math.round(this.online.conn.rtt)}`, this.online.conn.rtt > 150);
    row('INPUT LEAD', `${lead} / ${net.lead.target}`, lead < 0);
    row('CLOCK RATE', net.rate.toFixed(3), Math.abs(net.rate - 1) > 0.06);
    row('CLOCK JUMPS', `${s.jumps}`);
    row('SLOW FRAMES', `${s.slowFrames}`);
    row('FIX M/S', s.corrPerSec.toFixed(2), s.corrPerSec > 0.5);
    row('BIGGEST FIX M', s.corrMax.toFixed(2), s.corrMax > 0.5);
    row('RESIM TICKS', `${net.predictor.lastResim}`);
  }

  private drawTelemetry(ctx: CanvasRenderingContext2D, x: number, top: number): void {
    const car = this.player;
    let y = top;
    const slipDeg = (car.slip * 180) / Math.PI;
    const inp = this.session.inputs[car.id];
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 4, y - 3, 118, 84);
    const row = (label: string, value: string, color = '#ffffff') => {
      drawText(ctx, label, x, y, { color: '#9aa4b8' });
      drawText(ctx, value, x + 110, y, { color, align: 'right' });
      y += 9;
    };
    const state = car.spinTicks > 0 ? 'SPIN' : car.sliding ? 'SLIDE' : 'GRIP';
    row('STATE', state, car.spinTicks > 0 ? '#ff4a3a' : car.sliding ? '#ffd84a' : '#9cff9c');
    row('SLIP', `${slipDeg.toFixed(1)}°`);
    row('LAT G', (car.latAccel / 9.81).toFixed(2));
    row('YAW', `${car.angVel.toFixed(2)}`);
    row('SURFACE', SURFACES[car.surfRear]?.name.toUpperCase() ?? '?');
    row('DIST', `${car.raceDist.toFixed(0)} M`);
    const bar = (label: string, v: number, color: string, centered = false) => {
      drawText(ctx, label, x, y, { color: '#9aa4b8' });
      const bx = x + 36;
      const bw = 74;
      ctx.fillStyle = '#222';
      ctx.fillRect(bx, y, bw, 6);
      ctx.fillStyle = color;
      if (centered) {
        const mid = bx + bw / 2;
        const len = Math.round((v * bw) / 2);
        ctx.fillRect(Math.min(mid, mid + len), y, Math.abs(len) || 1, 6);
      } else {
        ctx.fillRect(bx, y, Math.round(v * bw), 6);
      }
      y += 9;
    };
    bar('STEER', car.steer, '#5ac8fa', true);
    bar('GAS', inp.throttle, '#9cff9c');
    bar('BRAKE', inp.brake, '#ff6b5e');
  }

  // ------------------------------------------------------------ debug/test

  /** Run `ticks` simulation steps immediately and render one frame (testing). */
  advance(ticks: number): void {
    for (let i = 0; i < ticks; i++) this.fixedStep();
    this.renderFrame(0, ticks * DT);
  }

  /**
   * Pixel-crawl test: render, move the camera exactly k low-res pixels right
   * (then up), render again and compare the overlapping static image. Cars,
   * particles and animation are frozen/hidden. Returns the share of identical pixels.
   */
  crawlTest(k = 8): { horizontal: number; vertical: number } {
    const wasPaused = this.paused;
    this.paused = true;
    const hidden: THREE.Object3D[] = [...this.view.cars.map((c) => c.root), this.view.particles.points];
    for (const o of hidden) o.visible = false;
    const frozen = animTime.value;
    const vp = this.renderer.viewports[0];
    const cam = vp.cam;
    const base = this.camTargets[0].clone();
    const p = cam.metersPerPixel;
    const shot = (tx: number, tz: number) => {
      cam.update(tx, 0, tz, vp.w, vp.h);
      this.updateSun(new THREE.Vector3(tx, 0, tz));
      animTime.value = frozen;
      this.renderer.renderView(this.scene, 0);
      const out = vp.post.out;
      const buf = new Uint8Array(out.width * out.height * 4);
      this.renderer.gl.readRenderTargetPixels(out, 0, 0, out.width, out.height, buf);
      return { buf, w: out.width, h: out.height };
    };
    const a = shot(base.x, base.z);
    const b = shot(base.x + k * p, base.z);
    const c = shot(base.x, base.z - (k * p) / Math.sin(cam.tilt));
    const compare = (A: typeof a, B: typeof a, dx: number, dy: number) => {
      let same = 0;
      let total = 0;
      for (let y = k + 2; y < A.h - k - 2; y++) {
        for (let x = k + 2; x < A.w - k - 2; x++) {
          const ia = ((y + dy) * A.w + (x + dx)) * 4;
          const ib = (y * B.w + x) * 4;
          total++;
          if (A.buf[ia] === B.buf[ib] && A.buf[ia + 1] === B.buf[ib + 1] && A.buf[ia + 2] === B.buf[ib + 2]) same++;
        }
      }
      return same / total;
    };
    const result = { horizontal: compare(a, b, k, 0), vertical: compare(a, c, 0, k) };
    for (const o of hidden) o.visible = true;
    this.paused = wasPaused;
    return result;
  }

  /** Use the graphics level from the settings (or AUTO's current pick). */
  applyQuality(): void {
    const g = this.settings.graphics;
    const level = g === 0 ? this.autoQuality : g - 1;
    this.quality = level;
    const size = QUALITY_SHADOW[level];
    this.sun.castShadow = size > 0;
    if (size > 0 && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (this.view) this.view.particles.density = QUALITY_PARTICLES[level];
  }

  /** AUTO graphics: step down when racing stays below AUTO_MIN_FPS. */
  private watchQuality(dt: number): void {
    const w = this.qualityWatch;
    const now = performance.now() / 1000;
    if (this.settings.graphics !== 0 || this.mode !== 'race' || this.paused || document.hidden || dt > 0.2 || w.grace > 0) {
      if (w.grace > 0 && this.mode === 'race' && !this.paused) w.grace -= dt;
      w.time = now;
      w.frames = 0;
      return;
    }
    w.frames++;
    // Wall-clock time: dt is capped, so on a very slow machine it undercounts.
    const span = now - w.time;
    if (span < 3) return;
    const fps = w.frames / span;
    w.time = now;
    w.frames = 0;
    if (fps >= AUTO_MIN_FPS || this.autoQuality >= QUALITY_NAMES.length - 1) return;
    this.autoQuality++;
    try {
      localStorage.setItem(AUTO_QUALITY_KEY, String(this.autoQuality));
    } catch {
      // Not remembered.
    }
    this.applyQuality();
    this.flashMessage(`GRAPHICS ${QUALITY_NAMES[this.autoQuality]} (AUTO)`, 2);
    w.grace = 2;
  }

  /** Average milliseconds to simulate + render a frame (synchronised with the GPU). */
  bench(frames = 120): { msPerFrame: number; lowRes: [number, number]; views: number } {
    const gl = this.renderer.gl;
    const px = new Uint8Array(4);
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      this.fixedStep();
      this.renderFrame(0, DT);
    }
    gl.readRenderTargetPixels(this.renderer.viewports[0].post.out, 0, 0, 1, 1, px);
    return {
      msPerFrame: +((performance.now() - t0) / frames).toFixed(2),
      lowRes: [this.renderer.lowW, this.renderer.lowH],
      views: this.renderer.viewCount,
    };
  }

  /** Debug split screen: toggles a second view following car 1. */
  toggleSplit(): void {
    const r = this.renderer;
    r.setSplit(!r.isSplit);
    for (const vp of r.viewports) {
      vp.cam.follow = false;
    }
    this.camInit[1] = false;
  }
}

/** Parts joined with wide gaps, narrower ones, then fewer parts until the line fits `room`. */
function fitLine(parts: string[], room: number): string {
  for (let n = parts.length; n > 1; n--) {
    for (const gap of ['   ', '  ']) {
      const line = parts.slice(0, n).join(gap);
      if (textWidth(line) <= room) return line;
    }
  }
  return parts[0];
}

/** Largest text scale (2 or 1) at which the menu fits between top and bottom. */
function fitScale(menu: Menu, top: number, bottom: number): number {
  return top + menu.items.length * (LINE_H * 2 + 4) <= bottom ? 2 : 1;
}

/** "ARROWS" / "WASD" style summary of the four driving keys. */
function driveKeys(b: KeyBinding): string {
  const first = (a: 'gas' | 'left' | 'brake' | 'right') => b[a][0] ?? '';
  const four = [first('gas'), first('left'), first('brake'), first('right')].join(',');
  if (four === 'ArrowUp,ArrowLeft,ArrowDown,ArrowRight') return b.gas[1] === 'KeyW' ? 'ARROWS/WASD' : 'ARROWS';
  if (four === 'KeyW,KeyA,KeyS,KeyD') return 'WASD';
  return [keysLabel(b, 'gas'), keysLabel(b, 'left'), keysLabel(b, 'brake'), keysLabel(b, 'right')].join(' ');
}

/** Title logo width: smaller on short (phone) screens so the menus fit. */
function logoWidth(W: number, H: number): number {
  return Math.min(W - 40, 420, Math.round(H * 1.15));
}
