import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ChargerLocation, GamePhase, InputState, MissionDef, RunSummary } from '../types';
import { PassengerSystem, PassengerTrip } from '../gameplay/PassengerSystem';
import { InteractionDialog, DialogButton } from '../ui/InteractionDialog';
import { EconomyPanel } from '../ui/EconomyPanel';
import { PASSENGER_SEATS, chargingCostPerPct, chargingCostEstimate, makeTransactionId } from '../config/economy';
import { PaxDestMark } from '../minimap/Minimap';
import { TrafficUnit, setTrafficTemplate } from '../traffic/TrafficVehicle';
import { GeoWorldManager } from '../geo/GeoWorldManager';
import { GeoTrafficManager } from '../traffic/GeoTrafficManager';
import { GeoNavigation, NavUpdate } from '../geo/GeoNavigation';
import { DebugPanel } from '../ui/DebugPanel';
import { worldToLatLon } from '../geo/GeoCoordinates';
import { SaveManager } from '../save/SaveManager';
import { AudioManager } from '../audio/AudioManager';
import { ActiveRenderer, createRenderer } from './Renderer';
import { GameLoop } from './GameLoop';
import { SceneManager } from './SceneManager';
import { WorldManager } from '../world/WorldManager';
import { AutoRickshaw } from '../vehicle/AutoRickshaw';
import { buildDetailedRickshaw } from '../vehicle/AutoRickshawModel';
import { buildRickshawArtTexture } from '../world/ProceduralTextures';
import { STICKER_OPTIONS } from '../config/catalog';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { VehicleController } from '../vehicle/VehicleController';
import { VehicleDamage } from '../vehicle/VehicleDamage';
import { TrafficManager } from '../traffic/TrafficManager';
import { PedestrianManager } from '../pedestrians/PedestrianManager';
import { CameraManager } from '../camera/CameraManager';
import { BatterySystem } from '../gameplay/BatterySystem';
import { NitroSystem } from '../gameplay/NitroSystem';
import { ScoreManager } from '../gameplay/ScoreManager';
import { MissionManager } from '../gameplay/MissionManager';
import { Minimap } from '../minimap/Minimap';
import { MapManager } from '../minimap/MapManager';
import { KeyboardControls } from '../controls/KeyboardControls';
import { GamepadControls } from '../controls/GamepadControls';
import { MainMenu } from '../ui/MainMenu';
import { GameHUD } from '../ui/GameHUD';
import { PauseMenu } from '../ui/PauseMenu';
import { GarageUI } from '../ui/GarageUI';
import { MissionsUI } from '../ui/MissionsUI';
import { SettingsUI } from '../ui/SettingsUI';
import { getDistrictById, getDistrictAt } from '../config/districts';
import { MISSIONS } from '../config/missions';
import { NEWSPAPER_HEADLINES, formatTaka, toBnDigits } from '../config/headlines';

export class Game {
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;
  private loadingEl: HTMLElement;

  private save = new SaveManager();
  private audio!: AudioManager;
  private renderer!: ActiveRenderer;
  private loop!: GameLoop;
  private sceneMgr!: SceneManager;
  private world!: WorldManager;
  private rickshaw!: AutoRickshaw;
  private physics!: VehiclePhysics;
  private controller = new VehicleController();
  private damage!: VehicleDamage;
  private traffic!: TrafficManager;
  private pedestrians!: PedestrianManager;
  private cameraMgr = new CameraManager();
  private battery = new BatterySystem();
  private nitro = new NitroSystem();
  private score = new ScoreManager();
  private missions!: MissionManager;
  private minimap!: Minimap;
  private fullMap!: MapManager;

  private keyboard!: KeyboardControls;
  private gamepad = new GamepadControls();
  private mainMenu!: MainMenu;
  private hud!: GameHUD;
  private pauseMenu!: PauseMenu;
  private garageUI!: GarageUI;
  private missionsUI!: MissionsUI;
  private settingsUI!: SettingsUI;

  private phase: GamePhase = 'loading';
  private selectedDistrictId = 'motijheel';
  private input: InputState = {
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    steerAnalog: 0,
    throttleAnalog: 0,
    brakeAnalog: 0,
    nitro: false,
    horn: false,
    soundBomb: false,
    lookBack: false,
  };
  private hudLookBack = false;
  private lastNitroActive = false;
  private sessionSaveTimer = 0;
  // v2 geo (real Dhaka OSM) state
  private geoWorld: GeoWorldManager | null = null;
  private geoTraffic: GeoTrafficManager | null = null;
  private geoNav = new GeoNavigation();
  private geoLoadPromise: Promise<void> | null = null;
  private worldMode: 'grid' | 'geo' = 'grid';
  private debugPanel!: DebugPanel;
  private navToastTimer = 0;
  private lastNav: NavUpdate | null = null;
  private physicsMs = 0;
  private trafficMs = 0;
  private frameMs = 0;
  // Street-life add-on state
  private passengerSystem!: PassengerSystem;
  private interactionDialog!: InteractionDialog;
  private dialogKind: 'passenger' | 'chargeOffer' | 'charging' | null = null;
  private passengerOfferId: number | null = null;
  private chargeDeclinedId: string | null = null;
  private chargingSession: { charger: ChargerLocation; target: number; costPerPct: number; costTotal: number; prevCharge: number; startCharge: number; transactionId: string } | null = null;
  private cableLine!: THREE.Line;
  private cablePlug!: THREE.Mesh;
  private lowBattWarned = false;
  private gridNavTarget: { x: number; z: number } | null = null;
  private passengerGridTarget: { x: number; z: number } | null = null;
  private passengerNavKey: string | null = null;
  private activePassengerId: string | null = null;
  private fullToastUntil = 0;
  private economyPanel!: EconomyPanel;
  private lastElapsed = 0;
  private physicsOverlayOn = false;
  private debugPhysGroup!: THREE.Group;
  private velArrow!: THREE.ArrowHelper;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.loadingEl = document.createElement('div');
    this.loadingEl.className = 'loading-screen';
    this.loadingEl.innerHTML = `
      <div class="loader-spinner"></div>
      <h1 class="brand-title" style="font-size:46px">মামার রাস্তা</h1>
      <p class="brand-sub">ঢাকার রাস্তা তৈরি হচ্ছে…</p>
    `;
    this.uiRoot.appendChild(this.loadingEl);
  }

  public async start(): Promise<void> {
    await this.save.init();
    this.audio = new AudioManager(this.save.data.settings);
    this.renderer = await createRenderer(this.canvas, this.save.data.settings.graphics);

    this.sceneMgr = new SceneManager();
    this.world = new WorldManager(this.sceneMgr.scene);
    // Initialize PBR environment, cascaded shadows, SSAO after sun is in scene
    this.renderer.initPostScene(this.sceneMgr.scene, this.cameraMgr.camera, this.sceneMgr.sun);
    // On-demand shadow map: SceneManager invalidates only when the frustum moves.
    this.sceneMgr.shadowInvalidator = () => this.renderer.invalidateShadows?.();
    this.rickshaw = new AutoRickshaw(this.save.data.customization, {
      glbUrl: `${import.meta.env.BASE_URL || './'}assets/vehicles/auto_rickshaw/${
        this.save.data.settings.graphics === 'low' ? 'auto_rickshaw_lod1.glb' : 'auto_rickshaw.glb'
      }`,
    });
    this.sceneMgr.scene.add(this.rickshaw.root);

    this.physics = new VehiclePhysics(this.world.roads);
    await this.physics.init(this.world.colliders);
    this.cameraMgr.setColliderProvider(() => this.physics.getAnalyticalColliders());

    this.damage = new VehicleDamage(this.sceneMgr.scene);
    this.traffic = new TrafficManager(this.sceneMgr.scene, this.save.data.settings.trafficDensity);
    void this.preloadTrafficTemplates();
    this.pedestrians = new PedestrianManager(this.sceneMgr.scene, this.save.data.settings.graphics);
    this.missions = new MissionManager(this.sceneMgr.scene);

    this.applyAllSettings();
    this.initUI();
    this.passengerSystem = new PassengerSystem(this.sceneMgr.scene, this.rickshaw.bodyPivot, {
      onDialogue: (text) => this.hud?.showToast(`🧍 ${text}`, 3.4),
      onAccepted: (trip) => this.onPassengerAccepted(trip),
      onTripComplete: (trip) => this.creditPassengerFare(trip),
    });
    this.passengerSystem.setWeatherMode(this.save.data.settings.weather);
    this.interactionDialog = new InteractionDialog(this.uiRoot);
    // Charging cable (visible only during a charging session).
    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18 * 3), 3));
    this.cableLine = new THREE.Line(cableGeo, new THREE.LineBasicMaterial({ color: 0xff8c1a }));
    this.cableLine.frustumCulled = false;
    this.cableLine.visible = false;
    this.sceneMgr.scene.add(this.cableLine);
    this.cablePlug = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.22, 0.3),
      new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.5 }),
    );
    this.cablePlug.visible = false;
    this.sceneMgr.scene.add(this.cablePlug);
    // Physics debug visuals (disabled unless toggled in the debug panel).
    this.debugPhysGroup = new THREE.Group();
    this.debugPhysGroup.name = 'PhysicsDebug';
    const contactMat = new THREE.MeshBasicMaterial({ color: 0x2ee6ff });
    for (const [cx3, cz3] of [[0, -1.24], [-0.78, 0.92], [0.78, 0.92]] as Array<[number, number]>) {
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), contactMat);
      marker.position.set(cx3, 0.06, cz3);
      this.debugPhysGroup.add(marker);
    }
    const comMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffcb1f }),
    );
    comMarker.name = 'CenterOfMass';
    comMarker.position.set(0, 0.62, -0.1);
    this.debugPhysGroup.add(comMarker);
    const boundBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.6, 1.3, 3.0)),
      new THREE.LineBasicMaterial({ color: 0xff3fa4 }),
    );
    boundBox.position.set(0, 0.65, 0);
    this.debugPhysGroup.add(boundBox);
    this.velArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 2, 0x39ff6a, 0.35, 0.18);
    this.debugPhysGroup.add(this.velArrow);
    this.debugPhysGroup.visible = false;
    this.sceneMgr.scene.add(this.debugPhysGroup);
    this.bindTouchCameraOrbit();

    window.addEventListener('resize', () => {
      this.cameraMgr.resize(window.innerWidth, window.innerHeight);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Position rickshaw in Dhaka street for animated live 3D menu backdrop
    const dist = getDistrictById(this.selectedDistrictId);
    this.physics.reset(dist.spawnX, dist.spawnZ, dist.spawnYaw);
    this.rickshaw.root.position.copy(this.physics.pos);
    this.rickshaw.root.rotation.y = this.physics.yaw;
    this.traffic.reset(this.physics.pos);
    this.pedestrians.reset(this.physics.pos);

    // v2: if the player last used the real OSM Dhaka map, preload it now
    // (the loading screen is still visible) and use it as the menu backdrop.
    if (this.save.data.settings.mapMode === 'geo') {
      try {
        await this.ensureGeoLoaded();
        this.activateGeoMode();
        const spawn = this.geoWorld!.spawnPoint();
        this.physics.reset(spawn.x, spawn.z, spawn.yaw);
        this.rickshaw.root.position.copy(this.physics.pos);
        this.rickshaw.root.rotation.y = this.physics.yaw;
        this.geoTraffic?.reset(this.physics.pos);
        this.pedestrians.reset(this.physics.pos);
        await this.geoWorld!.preloadAround(this.physics.pos.x, this.physics.pos.z);
      } catch (err) {
        console.warn('[Game] Geo world failed to load, staying on grid city:', err);
        this.save.data.settings.mapMode = 'grid';
        this.activateGridMode();
      }
    }

    (window as unknown as { __mamarGame?: Game }).__mamarGame = this;
    // Dev tool: export the detailed model as GLB (download) for the asset pipeline.
    (window as unknown as { __mamarExportRickshaw?: (detail?: string) => Promise<unknown> }).__mamarExportRickshaw =
      async (detail = 'high') => {
        const exporterMod = await import('three/addons/exporters/GLTFExporter.js');
        const rig = buildDetailedRickshaw(this.save.data.customization, detail === 'low' ? 'low' : 'high');
        const sticker = STICKER_OPTIONS.find((s) => s.id === this.save.data.customization.stickerId) ?? STICKER_OPTIONS[0];
        rig.mats.rearArt.map = buildRickshawArtTexture(
          sticker.slogan, sticker.bg, sticker.accent, this.save.data.customization.plateText,
        );
        rig.mats.rearArt.needsUpdate = true;
        rig.nitroFlames.forEach((f) => { f.visible = true; });
        const exporter = new exporterMod.GLTFExporter();
        const result = await exporter.parseAsync(rig.root, { binary: true });
        const buf = result as ArrayBuffer;
        const blob = new Blob([buf], { type: 'model/gltf-binary' });
        const fileName = detail === 'low' ? 'auto_rickshaw_lod1.glb' : 'auto_rickshaw.glb';
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        // Also upload to the local dev receiver (scripts/dev-save-server.py)
        // because in-app WebViews often swallow blob downloads.
        try {
          await fetch(`http://localhost:5199/save?name=${encodeURIComponent(fileName)}`, {
            method: 'POST',
            body: blob,
          });
        } catch {
          // download-only fallback
        }
        return { bytes: buf.byteLength, detail };
      };
    this.loop = new GameLoop((dt, elapsed) => this.tick(dt, elapsed));
    this.loop.start();

    this.loadingEl.hidden = true;
    this.showMenu();
  }

  private initUI(): void {
    this.mainMenu = new MainMenu(this.uiRoot, {
      onStart: () => {
        this.audio.playClick();
        this.startNewRun(MISSIONS[0], this.selectedDistrictId);
      },
      onContinue: () => {
        this.audio.playClick();
        void this.continueLastSession();
      },
      onDistrictPick: () => {
        this.audio.playClick();
        this.missionsUI.showDistricts(this.selectedDistrictId);
      },
      onMissions: () => {
        this.audio.playClick();
        this.missionsUI.showMissions(this.save.data);
      },
      onGarage: () => {
        this.audio.playClick();
        this.openGarage();
      },
      onDaily: () => {
        this.audio.playClick();
        this.missionsUI.showDaily(this.save.data);
      },
      onSettings: () => {
        this.audio.playClick();
        this.settingsUI.show(this.save.data.settings, this.renderer.backend, this.physics.isRapierActive);
      },
      onLeaderboard: () => {
        this.audio.playClick();
        this.missionsUI.showLeaderboard(this.save.data);
      },
      onHowTo: () => {
        this.audio.playClick();
        this.missionsUI.showGuide();
      },
      onMapModeToggle: () => {
        void this.toggleMapMode();
      },
    });

    this.debugPanel = new DebugPanel(this.uiRoot, {
      onOverlay: (name, visible) => {
        if (name === 'paths') {
          this.geoTraffic?.setPathsVisible(visible);
        } else if (name === 'physics') {
          this.physicsOverlayOn = visible;
          if (this.debugPhysGroup) this.debugPhysGroup.visible = visible;
        } else {
          this.geoWorld?.setOverlay(name, visible);
        }
      },
    });
    this.debugPanel.setVisible(this.save.data.settings.showDebug);
    this.economyPanel = new EconomyPanel(this.uiRoot);

    this.hud = new GameHUD(this.uiRoot, this.input, {
      onPause: () => this.togglePause(),
      onCameraCycle: () => this.cycleCamera(),
      onLookBack: (held) => (this.hudLookBack = held),
      onHorn: () => this.triggerHorn(),
      onSoundBomb: () => this.triggerSoundBomb(),
      onMapOpen: () => {
        if (this.phase === 'playing') {
          this.phase = 'paused';
          this.audio.updateEngine(0, false, false, false);
          this.fullMap.show();
        }
      },
      onRestart: () => this.startNewRun(this.missions.active, this.selectedDistrictId),
      onHome: () => this.showMenu(),
    });
    this.minimap = new Minimap(this.hud.minimapCanvas);

    this.fullMap = new MapManager(this.uiRoot, () => {
      if (this.phase === 'paused' && this.pauseMenu.el.hidden) {
        this.phase = 'playing';
      }
    });
    this.fullMap.onGeoDestinationPick = (x, z) => {
      if (this.worldMode !== 'geo' || !this.geoWorld?.graph) return;
      const ok = this.geoNav.setDestination(
        x, z, this.geoWorld.graph, this.physics.pos, this.physics.yaw,
        this.geoTraffic?.congestion,
      );
      if (ok && this.geoNav.destination) {
        this.geoWorld.setDestination(this.geoNav.destination.x, this.geoNav.destination.z);
        this.audio.playCoin();
        const upd = this.geoNav.update(this.geoWorld.graph, this.physics.pos, this.geoTraffic?.congestion);
        this.hud.showToast(upd.textBn || '🧭 গন্তব্য সেট হয়েছে!', 4);
      } else {
        this.hud.showToast('এই জায়গায় রোড পাওয়া যায়নি — অন্য জায়গায় ট্যাপ করুন', 2.4);
      }
    };

    this.pauseMenu = new PauseMenu(this.uiRoot, {
      onResume: () => {
        this.pauseMenu.hide();
        this.phase = 'playing';
      },
      onRestart: () => {
        this.pauseMenu.hide();
        this.startNewRun(this.missions.active, this.selectedDistrictId);
      },
      onMap: () => {
        this.pauseMenu.hide();
        this.fullMap.show();
      },
      onSettings: () => {
        this.settingsUI.show(this.save.data.settings, this.renderer.backend, this.physics.isRapierActive);
      },
      onEconomy: () => {
        this.audio.playClick();
        this.economyPanel.show(this.save.data, this.score.moneyEarned);
      },
      onHome: () => {
        this.pauseMenu.hide();
        this.saveSessionSnapshot();
        this.showMenu();
      },
    });

    this.garageUI = new GarageUI(this.uiRoot, {
      onClose: () => {
        this.garageUI.hide();
        this.showMenu();
      },
      onChanged: () => {
        this.rickshaw.applyCustomization(this.save.data.customization);
        this.save.scheduleSave();
      },
      onPreviewHorn: (id) => this.audio.playHorn(id),
    });

    this.missionsUI = new MissionsUI(this.uiRoot, {
      onSelectDistrict: (id) => {
        this.selectedDistrictId = id;
        this.mainMenu.show(this.save.data, this.selectedDistrictId);
      },
      onStartMission: (m) => this.startNewRun(m, m.startDistrictId),
      onClaimDaily: (id) => {
        const task = this.save.data.dailyTasks.find((t) => t.id === id);
        if (task && !task.claimed && task.current >= task.target) {
          task.claimed = true;
          this.save.data.money += task.reward;
          this.audio.playCoin();
          this.save.scheduleSave();
        }
      },
    });

    this.settingsUI = new SettingsUI(this.uiRoot, {
      onChange: () => {
        this.applyAllSettings();
        this.save.scheduleSave();
      },
      onResetSave: async () => {
        await this.save.reset();
        this.rickshaw.applyCustomization(this.save.data.customization);
        this.applyAllSettings();
        this.showMenu();
      },
    });

    this.keyboard = new KeyboardControls(this.input, {
      onHorn: () => {
        if (this.phase === 'playing') this.triggerHorn();
      },
      onSoundBomb: () => {
        if (this.phase === 'playing') this.triggerSoundBomb();
      },
      onCameraCycle: () => {
        if (this.phase === 'playing') this.cycleCamera();
      },
      onPauseToggle: () => {
        if (this.phase === 'playing' || this.phase === 'paused') this.togglePause();
      },
      onDebugToggle: () => {
        const v = this.debugPanel.toggle();
        this.save.data.settings.showDebug = v;
        this.save.scheduleSave();
      },
    });
  }

  // ---------- v2 geo world lifecycle ----------

  private async ensureGeoLoaded(): Promise<void> {
    if (this.geoWorld?.isReady) return;
    if (!this.geoLoadPromise) {
      this.geoLoadPromise = (async () => {
        this.geoWorld = new GeoWorldManager(this.sceneMgr.scene, this.world.textures);
        this.geoWorld.onChunkLoaded = (key, boxes) => {
          this.physics.addStaticColliders(key, boxes);
          if (this.worldMode === 'geo') this.physics.setColliders(this.geoWorld!.getActiveColliders());
        };
        this.geoWorld.onChunkUnloaded = (key) => {
          this.physics.removeStaticColliders(key);
          if (this.worldMode === 'geo') this.physics.setColliders(this.geoWorld!.getActiveColliders());
        };
        await this.geoWorld.load();
        if (this.geoWorld.graph) {
          this.geoTraffic = new GeoTrafficManager(
            this.sceneMgr.scene, this.geoWorld.graph, this.geoWorld, this.save.data.settings.trafficDensity,
          );
        }
      })();
    }
    await this.geoLoadPromise;
  }

  /** Detaches/reattaches inactive world roots from the scene graph so Three.js
   *  does not traverse ~2,200 hidden meshes every frame (measured +2 FPS). */
  private setRootAttached(root: THREE.Object3D, attached: boolean): void {
    const scene = this.sceneMgr.scene;
    if (attached && root.parent !== scene) scene.add(root);
    else if (!attached && root.parent === scene) scene.remove(root);
  }

  private activateGeoMode(): void {
    if (!this.geoWorld?.isReady) return;
    this.worldMode = 'geo';
    this.world.city.root.visible = false;
    this.setRootAttached(this.world.city.root, false);
    // Detach grid traffic while geo mode owns traffic (saves traversal & updates)
    this.traffic.root.visible = false;
    this.setRootAttached(this.traffic.root, false);
    this.geoWorld.root.visible = true;
    this.setRootAttached(this.geoWorld.root, true);
    const b = this.geoWorld.bounds;
    this.physics.setBounds({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ });
    this.physics.setGroundProvider((x, z, cy) => this.geoWorld!.groundHeightAt(x, z, cy));
    this.physics.setOnRoadProvider((x, z) => this.geoWorld!.isOnRoad(x, z));
    this.physics.setColliders(this.geoWorld.getActiveColliders());
    this.pedestrians.spawnProvider = null;
    this.pedestrians.setGeoGraph(this.geoWorld.graph);
    this.pedestrians.trafficProvider = () => this.geoTraffic?.units.map((u) => ({ x: u.mesh.position.x, z: u.mesh.position.z })) ?? [];
    this.passengerSystem?.setGeo(this.geoWorld.graph, this.geoWorld.pois);
    this.fullMap.setGeoMode(true);
  }

  private activateGridMode(): void {
    this.worldMode = 'grid';
    this.world.city.root.visible = true;
    this.setRootAttached(this.world.city.root, true);
    this.traffic.root.visible = true;
    this.setRootAttached(this.traffic.root, true);
    if (this.geoWorld) {
      this.geoWorld.root.visible = false;
      this.setRootAttached(this.geoWorld.root, false);
    }
    this.physics.setBounds(null);
    this.physics.setGroundProvider(null);
    this.physics.setOnRoadProvider(null);
    this.physics.setColliders(this.world.colliders);
    this.pedestrians.spawnProvider = null;
    this.pedestrians.setGeoGraph(null);
    this.pedestrians.trafficProvider = null;
    this.passengerSystem?.setGeo(null);
    this.geoNav.clear();
    this.geoWorld?.clearDestination();
    this.fullMap.setGeoMode(false);
  }

  private applyWorldVisibility(): void {
    const isGeo = this.worldMode === 'geo';
    this.world.city.root.visible = !isGeo;
    this.setRootAttached(this.world.city.root, !isGeo);
    this.traffic.root.visible = !isGeo;
    this.setRootAttached(this.traffic.root, !isGeo);
    if (this.geoWorld) {
      this.geoWorld.root.visible = isGeo;
      this.setRootAttached(this.geoWorld.root, isGeo);
    }
  }

  private async toggleMapMode(): Promise<void> {
    const s = this.save.data.settings;
    s.mapMode = s.mapMode === 'geo' ? 'grid' : 'geo';
    this.audio.playClick();
    this.save.scheduleSave();
    if (s.mapMode === 'geo') {
      this.loadingEl.hidden = false;
      try {
        await this.ensureGeoLoaded();
        this.activateGeoMode();
        const spawn = this.geoWorld!.spawnPoint();
        this.physics.reset(spawn.x, spawn.z, spawn.yaw);
        this.rickshaw.root.position.copy(this.physics.pos);
        this.rickshaw.root.rotation.y = this.physics.yaw;
        this.geoTraffic?.reset(this.physics.pos);
        this.pedestrians.reset(this.physics.pos);
        await this.geoWorld!.preloadAround(this.physics.pos.x, this.physics.pos.z);
        this.mainMenu.show(this.save.data, this.selectedDistrictId);
      } catch (err) {
        console.warn('[Game] Geo load failed:', err);
        s.mapMode = 'grid';
        this.save.scheduleSave();
        this.mainMenu.show(this.save.data, this.selectedDistrictId);
      } finally {
        this.loadingEl.hidden = true;
      }
    } else {
      this.activateGridMode();
      const dist = getDistrictById(this.selectedDistrictId);
      this.physics.reset(dist.spawnX, dist.spawnZ, dist.spawnYaw);
      this.rickshaw.root.position.copy(this.physics.pos);
      this.rickshaw.root.rotation.y = this.physics.yaw;
      this.traffic.reset(this.physics.pos);
      this.pedestrians.reset(this.physics.pos);
      this.mainMenu.show(this.save.data, this.selectedDistrictId);
    }
  }

  private geoPedestrianSpawn(playerPos: THREE.Vector3, minDist: number): { x: number; z: number; dirX: number; dirZ: number; speed: number } | null {
    const graph = this.geoWorld?.graph;
    if (!graph) return null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = minDist + Math.random() * 55;
      const px = playerPos.x + Math.cos(angle) * dist;
      const pz = playerPos.z + Math.sin(angle) * dist;
      const hit = graph.nearestEdge(px, pz, 140);
      if (!hit || hit.dist > 24) continue;
      const edge = hit.edge;
      if (edge.tunnel) continue;
      const dirSign: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const shape = graph.directedShape(edge.id, dirSign);
      const s = Math.random() * shape.len;
      const pos = new THREE.Vector2();
      const tan = new THREE.Vector2();
      graph.pointAt(edge.id, dirSign, s, pos, tan);
      const side = Math.random() < 0.5 ? -1 : 1;
      const lateral = side * (edge.w / 2 + 1.3 + Math.random() * 0.9);
      const nx = -tan.y, nz = tan.x;
      const standing = Math.random() < 0.22;
      const dirAlong = Math.random() < 0.5 ? 1 : -1;
      return {
        x: pos.x + nx * lateral,
        z: pos.y + nz * lateral,
        dirX: tan.x * dirAlong,
        dirZ: tan.y * dirAlong,
        speed: standing ? 0 : 1.0 + Math.random() * 1.2,
      };
    }
    return null;
  }

  private activeTrafficUnits(): TrafficUnit[] {
    return this.worldMode === 'geo' && this.geoTraffic ? this.geoTraffic.units : this.traffic.units;
  }

  private updateDebugPanel(dt: number): void {
    if (this.physicsOverlayOn && this.debugPhysGroup) {
      this.debugPhysGroup.visible = true;
      this.debugPhysGroup.position.copy(this.physics.renderPos);
      this.debugPhysGroup.rotation.y = this.physics.renderYaw;
      this.velArrow.position.set(0, 0.9, 0);
      this.velArrow.setDirection(new THREE.Vector3(0, 0, -1));
      this.velArrow.setLength(1 + Math.abs(this.physics.speed) * 0.3, 0.35, 0.18);
    } else if (this.debugPhysGroup) {
      this.debugPhysGroup.visible = false;
    }
    if (!this.debugPanel?.visible) return;
    const pos = this.physics.pos;
    const latlon = worldToLatLon(pos.x, pos.z);
    let roadLabel = 'grid city';
    let roadId = '-';
    let nodeId = '-';
    let chunkId = '-';
    if (this.worldMode === 'geo' && this.geoWorld) {
      const graph = this.geoWorld.graph;
      const hit = graph?.nearestEdge(pos.x, pos.z, 200);
      if (hit) {
        roadLabel = hit.edge.name || hit.edge.ref || hit.edge.cls;
        roadId = `edge#${hit.edge.id}`;
      }
      const node = graph?.nearestNode(pos.x, pos.z, 300);
      if (node) nodeId = String(node.id);
      const cell = this.geoWorld.isReady ? this.geoWorld.cellOf(pos.x, pos.z) : null;
      chunkId = cell ? this.geoWorld.cellKey(cell.ix, cell.iz) : '-';
    }
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    this.debugPanel.update(dt, {
      lat: latlon.lat,
      lon: latlon.lon,
      worldX: pos.x,
      worldZ: pos.z,
      roadLabel,
      roadId,
      nodeId,
      chunkId,
      activeChunks: this.geoWorld?.loadedChunkCount ?? 0,
      trafficCount: this.activeTrafficUnits().length,
      pedestrianCount: this.pedestrians.units.length,
      fps: this.loop.fps,
      frameMs: this.frameMs,
      physicsMs: this.physicsMs,
      trafficMs: this.trafficMs,
      rendererBackend: this.renderer.backend,
      rapierActive: this.physics.isRapierActive,
      memoryMb: mem ? mem.usedJSHeapSize / 1048576 : null,
      mapMode: this.worldMode,
      accelMs2: this.physics.longAccel,
      steerDeg: (this.physics.steerAngle * 180) / Math.PI,
      yawRateDeg: (this.physics.yawRate * 180) / Math.PI,
      motorForceN: this.physics.motorForceN,
      brakeForceN: this.physics.brakeForceN,
      rollingForceN: this.physics.rollingForceN,
      dragForceN: this.physics.dragForceN,
      slopeForceN: this.physics.slopeForceN,
      gripPct: Math.round(this.physics.gripRatio * 100),
      suspensionMm: this.physics.suspensionX * 1000,
      stepLabel: 'fixed 1/120s',
    });
  }

  private bindTouchCameraOrbit(): void {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'garage' && this.phase !== 'playing') return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (this.phase === 'garage') {
        this.cameraMgr.garageAngle -= dx * 0.01;
        this.cameraMgr.orbitPitch = THREE.MathUtils.clamp(this.cameraMgr.orbitPitch + dy * 0.006, -0.1, 0.75);
      } else if (this.phase === 'playing' && this.cameraMgr.mode === 'free') {
        this.cameraMgr.orbitYaw -= dx * 0.008;
        this.cameraMgr.orbitPitch = THREE.MathUtils.clamp(this.cameraMgr.orbitPitch + dy * 0.005, 0.05, 0.8);
      }
    });
    window.addEventListener('pointerup', () => (dragging = false));
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.phase === 'garage') {
          this.cameraMgr.garageZoom = THREE.MathUtils.clamp(this.cameraMgr.garageZoom + e.deltaY * 0.004, 3.6, 8.5);
        }
      },
      { passive: true },
    );
  }

  private applyAllSettings(): void {
    const s = this.save.data.settings;
    this.renderer.applyPreset(s.graphics);
    this.sceneMgr.applyGraphics(s.graphics);
    this.sceneMgr.applyWeather(s.weather);
    this.world.applyGraphics(s.graphics);
    this.world.applyWeather(s.weather);
    this.traffic.setDensity(s.trafficDensity);
    this.geoTraffic?.setDensity(s.trafficDensity);
    this.pedestrians.applyGraphics(s.graphics);
    this.pedestrians.setWeatherMode(s.weather);
    this.passengerSystem?.setWeatherMode(s.weather);
    this.audio.updateSettings(s);
    this.cameraMgr.mode = s.cameraMode;
    if (this.debugPanel) this.debugPanel.setVisible(s.showDebug);
  }

  private showMenu(): void {
    this.phase = 'menu';
    this.hud.hide();
    this.hud.hidePaper();
    this.garageUI.hide();
    this.pauseMenu.hide();
    this.audio.updateEngine(0, false, false, false);
    this.applyWorldVisibility();
    if (this.worldMode === 'geo' && this.geoWorld?.isReady) {
      const spawn = this.geoWorld.spawnPoint();
      this.physics.reset(spawn.x, spawn.z, spawn.yaw);
      this.geoTraffic?.reset(this.physics.pos);
      this.pedestrians.reset(this.physics.pos);
      this.passengerSystem?.reset(this.physics.pos);
    } else {
      const dist = getDistrictById(this.selectedDistrictId);
      this.physics.reset(dist.spawnX, dist.spawnZ, dist.spawnYaw);
      this.passengerSystem?.reset(this.physics.pos);
    }
    this.rickshaw.root.position.copy(this.physics.pos);
    this.rickshaw.root.rotation.y = this.physics.yaw;
    this.mainMenu.show(this.save.data, this.selectedDistrictId);
  }

  private openGarage(): void {
    this.phase = 'garage';
    this.mainMenu.hide();
    this.hud.hide();
    // Garage always uses the grid-city backdrop street.
    this.world.city.root.visible = true;
    if (this.geoWorld) this.geoWorld.root.visible = false;
    this.passengerSystem?.clearAll();
    this.physics.reset(3.5, 85, 0);
    this.rickshaw.root.position.copy(this.physics.pos);
    this.rickshaw.root.rotation.y = 0;
    this.garageUI.show(this.save.data);
  }

  private async startNewRun(mission: MissionDef, districtId: string): Promise<void> {
    this.audio.unlock();
    this.endChargingSession(false);
    this.closeInteractionDialog();
    this.gridNavTarget = null;
    this.passengerGridTarget = null;
    this.passengerNavKey = null;
    this.activePassengerId = null;
    this.lowBattWarned = false;
    this.chargeDeclinedId = null;
    this.selectedDistrictId = districtId;

    if (this.save.data.settings.mapMode === 'geo') {
      this.loadingEl.hidden = false;
      try {
        await this.ensureGeoLoaded();
        this.activateGeoMode();
        const spawn = this.geoWorld!.spawnPoint();
        this.physics.reset(spawn.x, spawn.z, spawn.yaw);
        this.battery.reset(100);
        this.nitro.reset(100);
        this.score.reset();
        this.damage.reset();
        this.missions.start(MISSIONS[0]); // grid mission targets do not apply on the OSM map
        this.geoTraffic?.reset(this.physics.pos);
        this.pedestrians.reset(this.physics.pos);
        this.passengerSystem.reset(this.physics.pos);
        this.geoNav.clear();
        this.geoWorld!.clearDestination();
        await this.geoWorld!.preloadAround(this.physics.pos.x, this.physics.pos.z);
        this.mainMenu.hide();
        this.garageUI.hide();
        this.pauseMenu.hide();
        this.hud.show();
        this.hud.showToast('🗺️ আসল ঢাকা OSM রোড! মানচিত্র (মিনিম্যাপ) ট্যাপ করে গন্তব্য বাছুন', 5);
        this.phase = 'playing';
        return;
      } catch (err) {
        console.warn('[Game] Geo run failed, falling back to grid city:', err);
        this.save.data.settings.mapMode = 'grid';
        this.activateGridMode();
      } finally {
        this.loadingEl.hidden = true;
      }
    }

    if (this.worldMode === 'geo') this.activateGridMode();
    const dist = getDistrictById(districtId);
    this.physics.reset(dist.spawnX, dist.spawnZ, dist.spawnYaw);
    this.battery.reset(100);
    this.nitro.reset(100);
    this.score.reset();
    this.damage.reset();
    this.missions.start(mission);
    this.traffic.reset(this.physics.pos);
    this.pedestrians.reset(this.physics.pos);
    this.passengerSystem.reset(this.physics.pos);
    this.mainMenu.hide();
    this.garageUI.hide();
    this.pauseMenu.hide();
    this.hud.show();
    if (mission.mode !== 'free_drive') {
      this.hud.showToast(`${mission.icon} ${mission.titleBn}: ${mission.descBn}`, 4.5);
    }
    this.phase = 'playing';
  }

  private async continueLastSession(): Promise<void> {
    const snap = this.save.data.lastSession;
    if (!snap) {
      void this.startNewRun(MISSIONS[0], this.selectedDistrictId);
      return;
    }
    this.audio.unlock();
    if ((snap.mapMode ?? this.save.data.settings.mapMode) === 'geo') {
      this.save.data.settings.mapMode = 'geo';
      this.loadingEl.hidden = false;
      try {
        await this.ensureGeoLoaded();
        this.activateGeoMode();
        this.physics.reset(snap.x, snap.z, snap.yaw);
        this.battery.reset(Math.max(20, snap.battery));
        this.nitro.reset(snap.nitro);
        this.score.reset();
        this.score.damageScore = snap.score;
        this.score.distanceM = snap.distance;
        this.damage.integrity = Math.max(25, 100 - snap.damage);
        this.missions.start(MISSIONS[0]);
        this.geoTraffic?.reset(this.physics.pos);
        this.pedestrians.reset(this.physics.pos);
        this.passengerSystem.reset(this.physics.pos);
        const savedTrips = snap.passengerTrips?.length ? snap.passengerTrips : snap.passengerTrip ? [snap.passengerTrip] : [];
        if (savedTrips.length > 0) {
          this.passengerSystem.restoreTrips(savedTrips, this.physics.pos, snap.yaw);
          this.refreshPassengerNavigation();
        }
        await this.geoWorld!.preloadAround(this.physics.pos.x, this.physics.pos.z);
        this.mainMenu.hide();
        this.hud.show();
        this.phase = 'playing';
        return;
      } catch (err) {
        console.warn('[Game] Geo continue failed:', err);
        this.save.data.settings.mapMode = 'grid';
        this.activateGridMode();
      } finally {
        this.loadingEl.hidden = true;
      }
    }
    const m = MISSIONS.find((x) => x.id === snap.missionId) ?? MISSIONS[0];
    this.selectedDistrictId = snap.districtId;
    this.physics.reset(snap.x, snap.z, snap.yaw);
    this.battery.reset(Math.max(20, snap.battery));
    this.nitro.reset(snap.nitro);
    this.score.reset();
    this.score.damageScore = snap.score;
    this.score.distanceM = snap.distance;
    this.damage.integrity = Math.max(25, 100 - snap.damage);
    this.missions.start(m);
    this.traffic.reset(this.physics.pos);
    this.pedestrians.reset(this.physics.pos);
    this.passengerSystem.reset(this.physics.pos);
    const savedTrips = snap.passengerTrips?.length ? snap.passengerTrips : snap.passengerTrip ? [snap.passengerTrip] : [];
    if (savedTrips.length > 0) {
      this.passengerSystem.restoreTrips(savedTrips, this.physics.pos, snap.yaw);
      this.refreshPassengerNavigation();
    }
    this.mainMenu.hide();
    this.hud.show();
    this.phase = 'playing';
  }

  // ---------- Street-life interactions (passengers + charging) ----------

  private unlockAchievement(id: string, labelBn: string): void {
    const stats = this.save.data.passengerStats;
    if (stats.achievements.includes(id)) return;
    stats.achievements.push(id);
    this.save.addXp(40);
    this.save.scheduleSave();
    window.setTimeout(() => this.hud?.showToast(`🏆 অর্জন: ${labelBn} (+40 XP)`, 3.2), 1300);
  }

  /** Recompute the active passenger destination (nearest remaining first). */
  private refreshPassengerNavigation(): void {
    const trips = this.passengerSystem.activeTrips();
    const px = this.physics.pos.x;
    const pz = this.physics.pos.z;
    let best: PassengerTrip | null = null;
    let bestDist = Infinity;
    for (const t of trips) {
      const d = Math.hypot(t.destX - px, t.destZ - pz);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    this.activePassengerId = best?.passengerId ?? null;
    if (this.worldMode === 'geo' && this.geoWorld?.graph) {
      if (!best) {
        if (this.passengerNavKey) {
          this.geoNav.clear();
          this.geoWorld.clearDestination();
          this.passengerNavKey = null;
        }
        return;
      }
      const key = `${best.passengerId}:${best.seatIndex}`;
      if (key !== this.passengerNavKey) {
        if (this.geoNav.setDestination(best.destX, best.destZ, this.geoWorld.graph, this.physics.pos, this.physics.yaw, this.geoTraffic?.congestion)) {
          this.geoWorld.setDestination(best.destX, best.destZ);
          this.passengerNavKey = key;
        }
      }
    } else {
      this.passengerGridTarget = best ? { x: best.destX, z: best.destZ } : null;
    }
  }

  private passengerDestMarks(): PaxDestMark[] {
    return this.passengerSystem.activeTrips().map((t) => ({
      x: t.destX,
      z: t.destZ,
      color: PASSENGER_SEATS[Math.max(0, Math.min(2, t.seatIndex - 1))].color,
      labelBn: t.destNameBn,
      seat: t.seatIndex,
      active: t.passengerId === this.activePassengerId,
    }));
  }

  private onPassengerAccepted(trip: PassengerTrip): void {
    this.refreshPassengerNavigation();
    const seat = PASSENGER_SEATS[Math.max(0, Math.min(2, trip.seatIndex - 1))];
    this.hud.showToast(`🧍 যাত্রী উঠেছে (সিট ${toBnDigits(trip.seatIndex)}) → ${trip.destNameBn} • ভাড়া ৳${trip.fare}`, 3.6);
    void seat;
  }

  private creditPassengerFare(trip: PassengerTrip): void {
    // Duplicate-payment guard: one fare transaction per trip, ever.
    if (this.save.data.transactions.some((t) => t.refId === trip.transactionId)) return;
    this.score.moneyEarned += trip.fare;
    const stats = this.save.data.passengerStats;
    const today = new Date().toISOString().slice(0, 10);
    if (stats.todayDate !== today) {
      stats.todayDate = today;
      stats.todayFare = 0;
    }
    stats.tripsCompleted += 1;
    stats.totalFareEarned += trip.fare;
    stats.todayFare += trip.fare;
    stats.totalPassengerKm += trip.distanceM / 1000;
    this.save.data.transactions.unshift({
      id: makeTransactionId('txn'),
      type: 'PASSENGER_FARE',
      amount: trip.fare,
      labelBn: `যাত্রী ভাড়া — ${trip.destNameBn}`,
      date: today,
      refId: trip.transactionId,
    });
    this.save.data.transactions = this.save.data.transactions.slice(0, 100);
    this.save.data.tripHistory.unshift({
      id: trip.transactionId,
      passengerId: trip.passengerId,
      pickupBn: trip.pickupNameBn,
      destBn: trip.destNameBn,
      fare: trip.fare,
      distanceM: Math.round(trip.distanceM),
      status: 'completed',
      date: today,
    });
    this.save.data.tripHistory = this.save.data.tripHistory.slice(0, 50);
    this.audio.playCoin();
    this.hud.showToast(`যাত্রী নেমে গেছেন • ভাড়া পেয়েছেন ৳${trip.fare} • মোট আয় ৳${Math.round(this.score.moneyEarned)}`, 4);
    this.unlockAchievement('first_trip', 'প্রথম যাত্রী');
    if (stats.tripsCompleted >= 10) this.unlockAchievement('trips_10', 'অভিজ্ঞ অটোচালক (১০ ট্রিপ)');
    if (stats.totalFareEarned >= 1000) this.unlockAchievement('fare_1000', 'হাজার টাকার ভাড়া');
    this.save.addXp(Math.round(trip.distanceM * 0.05));
    this.save.scheduleSave();
    this.refreshPassengerNavigation();
  }

  private openPassengerOffer(actorId: number): void {
    this.dialogKind = 'passenger';
    this.passengerOfferId = actorId;
    this.audio.playClick();
    this.interactionDialog.show({
      title: 'যাত্রী উঠাবেন?',
      message: 'রাস্তার পাশে যাত্রী হাত তুলেছেন — উঠালে গন্তব্য ও ভাড়া ঠিক হবে।',
      buttons: [
        {
          label: 'যাত্রী নিন', primary: true,
          onClick: () => {
            const id = this.passengerOfferId;
            this.closeInteractionDialog();
            if (id !== null) this.passengerSystem.acceptOffer(id, this.physics.pos);
          },
        },
        {
          label: 'না ধন্যবাদ',
          onClick: () => {
            if (this.passengerOfferId !== null) this.passengerSystem.declineOffer(this.passengerOfferId, this.lastElapsed);
            this.closeInteractionDialog();
          },
        },
      ],
    });
  }

  private openChargeOffer(charger: ChargerLocation): void {
    if (this.battery.charge >= 99.5) {
      this.chargeDeclinedId = charger.id;
      this.hud.showToast('🔋 ব্যাটারি ইতিমধ্যে পূর্ণ!', 2.2);
      return;
    }
    this.dialogKind = 'chargeOffer';
    this.audio.playClick();
    const batteryLevel = this.save.data.upgrades.battery;
    const costPerPct = chargingCostPerPct(charger.type, batteryLevel);
    const typeBn = charger.type === 'shop' ? 'ছোট চার্জ দোকান' : charger.type === 'station' ? 'বড় চার্জিং স্টেশন' : 'চার্জ গ্যারেজ';
    void costPerPct;
    const buttons: DialogButton[] = [50, 80, 100]
      .filter((t) => t > this.battery.charge + 1)
      .map((t) => {
        const est = chargingCostEstimate(charger.type, batteryLevel, this.battery.charge, t);
        return {
          label: `${t}% পর্যন্ত (~৳${est})`,
          primary: t === 100,
          disabled: est > this.save.data.money,
          onClick: () => this.startChargingSession(charger, t),
        };
      });
    const cheapest = [50, 80, 100].filter((t) => t > this.battery.charge + 1)
      .map((t) => chargingCostEstimate(charger.type, batteryLevel, this.battery.charge, t));
    const insufficient = cheapest.length > 0 && Math.min(...cheapest) > this.save.data.money;
    buttons.push({
      label: 'পরে করব',
      onClick: () => {
        this.chargeDeclinedId = charger.id;
        this.closeInteractionDialog();
      },
    });
    this.interactionDialog.show({
      title: 'ব্যাটারি চার্জ দিতে চান?',
      message: charger.nameBn,
      infoHtml: `⚡ ${typeBn}${charger.bays ? ` • ${toBnDigits(charger.bays)}টি বে` : ''}${charger.fictional ? ' • ইন-গেম স্টেশন' : ''}<br>বর্তমান চার্জ: <b>${Math.round(this.battery.charge)}%</b> • আপনার টাকা: <b>৳${Math.round(this.save.data.money)}</b>${insufficient ? '<br><span style="color:#ff8a8a">আপনার কাছে পর্যাপ্ত টাকা নেই!</span>' : ''}`,
      buttons,
    });
  }

  private startChargingSession(charger: ChargerLocation, target: number): void {
    const costPerPct = chargingCostPerPct(charger.type, this.save.data.upgrades.battery);
    this.battery.beginCharge(target);
    this.chargingSession = {
      charger, target, costPerPct, costTotal: 0,
      prevCharge: this.battery.charge, startCharge: this.battery.charge,
      transactionId: makeTransactionId('chg'),
    };
    this.dialogKind = 'charging';
    this.cableLine.visible = true;
    this.cablePlug.visible = true;
    this.audio.playChargeTick();
    this.hud.showToast('⚡ চার্জিং শুরু হয়েছে…', 2.2);
  }

  private endChargingSession(recordHistory: boolean, toastText?: string): void {
    const session = this.chargingSession;
    if (session && recordHistory) {
      const gained = Math.round(this.battery.charge - session.startCharge);
      if (gained > 0) {
        const stats = this.save.data.passengerStats;
        stats.chargingSessions += 1;
        stats.totalChargedPct += gained;
        this.save.data.chargingHistory.unshift({
          date: new Date().toISOString().slice(0, 10),
          station: session.charger.nameBn,
          pct: gained,
          cost: Math.round(session.costTotal),
        });
        this.save.data.chargingHistory = this.save.data.chargingHistory.slice(0, 20);
        if (!this.save.data.transactions.some((t) => t.refId === session.transactionId)) {
          this.save.data.transactions.unshift({
            id: makeTransactionId('txn'),
            type: 'CHARGING_PAYMENT',
            amount: -Math.round(session.costTotal),
            labelBn: `ব্যাটারি চার্জ — ${session.charger.nameBn}`,
            date: new Date().toISOString().slice(0, 10),
            refId: session.transactionId,
          });
          this.save.data.transactions = this.save.data.transactions.slice(0, 100);
        }
        this.unlockAchievement('first_charge', 'প্রথম চার্জ');
        if (session.target >= 100 && this.battery.charge >= 99.5) {
          this.unlockAchievement('full_charge', 'ফুল চার্জ (১০০%)');
        }
        this.save.scheduleSave();
      }
    }
    this.battery.cancelCharge();
    this.chargingSession = null;
    this.cableLine.visible = false;
    this.cablePlug.visible = false;
    if (this.dialogKind === 'charging') this.closeInteractionDialog();
    if (toastText) this.hud.showToast(toastText, 3);
  }

  private closeInteractionDialog(): void {
    this.dialogKind = null;
    this.passengerOfferId = null;
    this.interactionDialog.hide();
  }

  private updateChargingSession(dt: number): void {
    void dt;
    const session = this.chargingSession;
    if (!session) {
      this.cableLine.visible = false;
      this.cablePlug.visible = false;
      return;
    }
    if (this.battery.takeJustFinished()) {
      this.audio.playCoin();
      this.endChargingSession(true, `✅ চার্জ সম্পন্ন! খরচ ৳${Math.round(session.costTotal)}`);
      return;
    }
    const distToStation = Math.hypot(session.charger.x - this.physics.pos.x, session.charger.z - this.physics.pos.z);
    if (distToStation > 8 || Math.abs(this.physics.speed) > 1.6) {
      this.endChargingSession(true, 'চার্জিং বন্ধ করা হয়েছে');
      return;
    }
    const gained = this.battery.charge - session.prevCharge;
    if (gained > 0) {
      const cost = gained * session.costPerPct;
      if (this.save.data.money >= cost) {
        this.save.data.money -= cost;
        session.costTotal += cost;
        this.save.data.passengerStats.totalChargingCost += cost;
        this.save.scheduleSave();
      } else {
        this.endChargingSession(true, '💸 টাকা শেষ! চার্জিং বন্ধ');
        return;
      }
      session.prevCharge = this.battery.charge;
    }
    const rate = this.battery.chargeRatePerSec(this.save.data.upgrades.battery);
    const etaSec = Math.max(0, Math.ceil((session.target - this.battery.charge) / rate));
    const span = Math.max(1, session.target - session.startCharge);
    this.interactionDialog.showProgress({
      title: `⚡ ${session.charger.nameBn}`,
      percent: ((this.battery.charge - session.startCharge) / span) * 100,
      currentPct: this.battery.charge,
      targetPct: session.target,
      speedText: `গতি ${rate.toFixed(1)}%/সে`,
      etaText: `বাকি ~${etaSec}s`,
      costText: `খরচ ৳${Math.round(session.costTotal)}`,
      onStop: () => this.endChargingSession(true, 'চার্জিং বন্ধ করা হয়েছে'),
    });
    this.cableLine.visible = true;
    this.cablePlug.visible = true;
    this.updateCableVisual(session.charger);
  }

  private updateCableVisual(charger: ChargerLocation): void {
    const fwd = this.physics.getForward();
    const anchor = new THREE.Vector3(charger.x, 1.15, charger.z);
    const plug = new THREE.Vector3(
      this.physics.pos.x - fwd.x * 1.35,
      this.physics.pos.y + 0.75,
      this.physics.pos.z - fwd.z * 1.35,
    );
    const attr = this.cableLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    const mid1 = anchor.clone().lerp(plug, 0.33);
    mid1.y -= 0.45;
    const mid2 = anchor.clone().lerp(plug, 0.66);
    mid2.y -= 0.5;
    const curve = new THREE.QuadraticBezierCurve3(anchor, mid1.clone().lerp(mid2, 0.5).add(new THREE.Vector3(0, -0.15, 0)), plug);
    for (let i = 0; i < 18; i++) {
      const p = curve.getPoint(i / 17);
      attr.setXYZ(i, p.x, p.y, p.z);
    }
    attr.needsUpdate = true;
    this.cablePlug.position.copy(plug);
    this.cablePlug.rotation.y = this.physics.yaw;
  }

  private updateInteractionTriggers(elapsed: number): void {
    const speedAbs = Math.abs(this.physics.speed);
    // Close offers if the player drives off.
    if (this.dialogKind === 'passenger' && speedAbs > 3.5) {
      if (this.passengerOfferId !== null) this.passengerSystem.declineOffer(this.passengerOfferId, elapsed);
      this.closeInteractionDialog();
    } else if (this.dialogKind === 'chargeOffer' && speedAbs > 3.5) {
      this.chargeDeclinedId = this.chargeDeclinedId; // keep cooldown id from offer charger if set below
      this.closeInteractionDialog();
    }
    if (this.dialogKind) return;

    // Low-battery: warn once per discharge + auto-navigate to nearest station.
    if (this.battery.charge < 22 && !this.lowBattWarned) {
      this.lowBattWarned = true;
      this.hud.showToast('⚠️ ব্যাটারি কম! কাছের চার্জিং স্টেশনে যান।', 4);
      const finder = this.worldMode === 'geo' && this.geoWorld ? this.geoWorld : this.world.roads;
      const nearest = finder.findNearestCharger(this.physics.pos.x, this.physics.pos.z);
      const charger = nearest.charger as ChargerLocation | undefined;
      if (charger && !this.passengerSystem.activeTrip()) {
        if (this.worldMode === 'geo' && this.geoWorld?.graph && !this.geoNav.destination) {
          if (this.geoNav.setDestination(charger.x, charger.z, this.geoWorld.graph, this.physics.pos, this.physics.yaw, this.geoTraffic?.congestion)) {
            this.geoWorld.setDestination(charger.x, charger.z);
          }
        } else if (this.worldMode === 'grid') {
          this.gridNavTarget = { x: charger.x, z: charger.z };
        }
      }
    }
    if (this.battery.charge > 50) this.lowBattWarned = false;

    if (speedAbs >= 1.4) return;
    const px = this.physics.pos.x;
    const pz = this.physics.pos.z;
    const occupancy = this.passengerSystem.occupancy();
    const hasPassengersAboard = occupancy.taken.some((t) => t);
    // Charging station offer first (player stopped at a station) — but not
    // while passengers are aboard waiting to be delivered.
    const finder = this.worldMode === 'geo' && this.geoWorld ? this.geoWorld : this.world.roads;
    const nearestCharger = finder.findNearestCharger(px, pz);
    const charger = nearestCharger.charger as ChargerLocation | undefined;
    if (!hasPassengersAboard && charger && nearestCharger.distance < 5.5) {
      if (this.chargeDeclinedId === charger.id) {
        if (nearestCharger.distance > 12) this.chargeDeclinedId = null;
        else return;
      }
      if (nearestCharger.distance < 5.5) {
        this.openChargeOffer(charger);
        // Remember which station this offer belongs to for decline handling.
        this.chargeDeclinedId = charger.id;
        return;
      }
    }
    if (charger && nearestCharger.distance > 12 && this.chargeDeclinedId === charger.id) {
      this.chargeDeclinedId = null;
    }
    // Passenger offer (or full-capacity rejection message).
    const offer = this.passengerSystem.nearestOffer(this.physics.pos, elapsed);
    if (offer) {
      if (occupancy.freeSeats.length === 0) {
        if (elapsed > this.fullToastUntil) {
          this.fullToastUntil = elapsed + 6;
          this.audio.tone(320, 0.16, 'square', 0.12, -60);
          this.hud.showToast('অটোরিকশার সব সিট ভর্তি!', 2.6);
        }
        return;
      }
      this.openPassengerOffer(offer.actorId);
    }
  }

  /** Loads Forge car + rickshaw GLBs as traffic templates (procedural fallback until ready). */
  private async preloadTrafficTemplates(): Promise<void> {
    const base = import.meta.env.BASE_URL || './';
    const loader = new GLTFLoader();
    try {
      const car = await loader.loadAsync(`${base}assets/vehicles/traffic/car.glb`);
      setTrafficTemplate('car', car.scene);
    } catch {
      /* procedural cars remain */
    }
    try {
      const rick = await loader.loadAsync(`${base}assets/vehicles/auto_rickshaw/auto_rickshaw_lod1.glb`);
      const toRemove: THREE.Object3D[] = [];
      rick.scene.traverse((o) => {
        if (/nitro|underglow|flame/i.test(o.name)) toRemove.push(o);
      });
      for (const o of toRemove) o.removeFromParent();
      setTrafficTemplate('auto', rick.scene);
      setTrafficTemplate('cng', rick.scene);
    } catch {
      /* procedural autos remain */
    }
  }

  private togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.updateEngine(0, false, false, false);
      this.pauseMenu.show();
    } else if (this.phase === 'paused') {
      this.pauseMenu.hide();
      this.fullMap.hide();
      this.phase = 'playing';
    }
  }

  private cycleCamera(): void {
    const mode = this.cameraMgr.cycleMode();
    this.save.data.settings.cameraMode = mode;
    this.save.scheduleSave();
    this.hud.showToast(`📷 ক্যামেরা: ${this.cameraMgr.getModeLabelBn()}`, 2.0);
  }

  private triggerHorn(): void {
    this.audio.playHorn(this.save.data.customization.hornId);
    if (this.worldMode === 'geo' && this.geoTraffic) this.geoTraffic.scareNearby(this.physics.pos, 18);
    else this.traffic.scareNearby(this.physics.pos, 18);
    this.pedestrians.scareNearby(this.physics.pos, 14);
    this.incrementDaily('daily_horn', 1);
  }

  private triggerSoundBomb(): void {
    if (!this.nitro.triggerSoundBomb()) {
      this.hud.showToast('💣 শব্দবোমা রিচার্জ হচ্ছে…', 1.6);
      return;
    }
    this.audio.playSoundBomb();
    this.cameraMgr.addShake(0.45);
    this.damage.spawnShockwave(this.physics.pos);
    if (this.worldMode === 'geo' && this.geoTraffic) this.geoTraffic.scareNearby(this.physics.pos, 32);
    else this.traffic.scareNearby(this.physics.pos, 32);
    this.pedestrians.scareNearby(this.physics.pos, 26);
    this.incrementDaily('daily_horn', 1);
    this.hud.showToast('💥 শব্দবোমা! রাস্তা ফাঁকা!', 2.0);
  }

  private incrementDaily(id: string, amount: number): void {
    const t = this.save.data.dailyTasks.find((x) => x.id === id);
    if (!t || t.claimed) return;
    t.current = Math.min(t.target, t.current + amount);
  }

  private saveSessionSnapshot(): void {
    const activeTrips = this.passengerSystem?.activeTrips() ?? [];
    const activeTrip = activeTrips[0] ?? null;
    const d = getDistrictAt(this.physics.pos.x, this.physics.pos.z);
    this.save.data.lastSession = {
      mapMode: this.worldMode,
      x: this.physics.pos.x,
      z: this.physics.pos.z,
      yaw: this.physics.yaw,
      battery: this.battery.charge,
      nitro: this.nitro.energy,
      damage: 100 - this.damage.integrity,
      score: this.score.damageScore,
      distance: this.score.distanceM,
      districtId: this.worldMode === 'geo' ? 'geo-dhaka' : d.id,
      missionId: this.missions.active.id,
      passengerTrip: activeTrip ? {
        passengerId: activeTrip.passengerId,
        seatIndex: activeTrip.seatIndex,
        pickupNameBn: activeTrip.pickupNameBn,
        destX: activeTrip.destX,
        destZ: activeTrip.destZ,
        destNameBn: activeTrip.destNameBn,
        fare: activeTrip.fare,
        distanceM: activeTrip.distanceM,
        transactionId: activeTrip.transactionId,
        phase: 'seated' as const,
      } : null,
      passengerTrips: activeTrips.map((t) => ({
        passengerId: t.passengerId,
        seatIndex: t.seatIndex,
        pickupNameBn: t.pickupNameBn,
        destX: t.destX,
        destZ: t.destZ,
        destNameBn: t.destNameBn,
        fare: t.fare,
        distanceM: t.distanceM,
        transactionId: t.transactionId,
        phase: 'seated' as const,
      })),
    };
    this.save.scheduleSave();
  }

  private finishRun(reasonBn: string, headlineBn: string, missionSuccess = false): void {
    this.phase = 'gameover';
    this.endChargingSession(false);
    this.closeInteractionDialog();
    this.audio.updateEngine(0, false, false, false);

    const totalCash = Math.round(this.score.moneyEarned + (missionSuccess ? this.missions.active.rewardMoney : 0));
    const isNewBest = this.score.damageScore > this.save.data.bestScore;
    if (isNewBest) this.save.data.bestScore = this.score.damageScore;
    this.save.data.money += totalCash;
    this.save.data.totalDamageScore += this.score.damageScore;
    this.save.data.totalDistance += this.score.distanceM;
    this.save.data.runsCount += 1;
    this.save.data.lastSession = null;
    this.save.addXp(Math.round(this.score.distanceM * 0.08 + this.score.damageScore * 0.02 + (missionSuccess ? this.missions.active.rewardXp : 0)));

    if (missionSuccess && !this.save.data.completedMissions.includes(this.missions.active.id)) {
      this.save.data.completedMissions.push(this.missions.active.id);
    }

    const district = getDistrictAt(this.physics.pos.x, this.physics.pos.z);
    const districtLabel = this.worldMode === 'geo' && this.geoWorld
      ? this.geoWorld.districtLabel(this.physics.pos.x, this.physics.pos.z)
      : district.nameBn;
    this.save.recordLeaderboard(this.score.damageScore, this.score.distanceM, districtLabel.split(' ')[0]);
    void this.save.saveNow();

    const summary: RunSummary = {
      reasonBn,
      headlineBn,
      score: this.score.damageScore,
      bestScore: this.save.data.bestScore,
      moneyEarned: totalCash,
      distanceM: this.score.distanceM,
      durationSec: this.score.durationSec,
      hits: this.score.hits,
      maxSpeedKmh: this.score.maxSpeedKmh,
      districtNameBn: districtLabel,
      isNewBest,
      level: this.save.data.level,
    };
    this.hud.showGameOver(summary);
  }

  private tick(dt: number, elapsed: number): void {
    this.gamepad.poll(this.input, {
      onHorn: () => {
        if (this.phase === 'playing') this.triggerHorn();
      },
      onSoundBomb: () => {
        if (this.phase === 'playing') this.triggerSoundBomb();
      },
      onCameraCycle: () => {
        if (this.phase === 'playing') this.cycleCamera();
      },
      onPauseToggle: () => {
        if (this.phase === 'playing' || this.phase === 'paused') this.togglePause();
      },
    });

    this.frameMs = this.frameMs * 0.9 + dt * 1000 * 0.1;
    this.lastElapsed = elapsed;
    if (this.phase === 'menu') {
      if (this.worldMode === 'geo' && this.geoWorld?.isReady) {
        const f = this.physics.getForward();
        this.geoWorld.update(dt, elapsed, this.physics.pos, f.x, f.z);
        this.geoTraffic?.update(dt, this.physics.pos, elapsed);
      } else {
        this.world.update(dt, elapsed, this.physics.pos);
      }
      this.pedestrians.update(dt, this.physics.pos);
      this.passengerSystem?.update(dt, elapsed, this.physics.pos, this.physics.yaw, 0);
      this.sceneMgr.update(dt, this.physics.pos);
      this.cameraMgr.updateMenu(elapsed, this.physics.pos);
      this.updateDebugPanel(dt);
      this.renderer.render(this.sceneMgr.scene, this.cameraMgr.camera);
      return;
    }

    if (this.phase === 'garage') {
      this.rickshaw.updateVisuals(dt, elapsed, 0, 0, false, false, 0);
      this.rickshaw.setBatteryFraction(this.battery.charge / 100);
      this.rickshaw.setHeadlights(this.save.data.settings.weather === 'evening' || this.save.data.settings.weather === 'rain');
      this.world.update(dt, elapsed, this.physics.pos);
      this.sceneMgr.update(dt, this.physics.pos);
      this.cameraMgr.updateGarage(dt, this.physics.pos);
      this.renderer.render(this.sceneMgr.scene, this.cameraMgr.camera);
      return;
    }

    if (this.phase === 'paused') {
      if (this.fullMap.isOpen) {
        if (this.worldMode === 'geo' && this.geoWorld?.isReady && this.geoWorld.graph) {
          this.fullMap.updateGeoProviders({
            graph: this.geoWorld.graph,
            bounds: this.geoWorld.bounds,
            congestion: this.geoTraffic?.congestion ?? new Map(),
            chargers: this.geoWorld.chargers,
            destination: this.geoNav.destination,
            routeEdgeIds: this.geoNav.getRouteEdgeIds(),
            traffic: (this.geoTraffic?.units ?? []).map((u) => ({
              x: u.mesh.position.x, z: u.mesh.position.z, lethal: u.lethal,
            })),
            passengerDests: this.passengerDestMarks(),
          });
          this.fullMap.renderGeo(this.physics.pos.x, this.physics.pos.z, this.physics.yaw);
        } else {
          this.fullMap.render(this.physics.pos.x, this.physics.pos.z, this.physics.yaw, this.missions.getCurrentTarget());
        }
      }
      this.updateDebugPanel(dt);
      this.renderer.render(this.sceneMgr.scene, this.cameraMgr.camera);
      return;
    }

    if (this.phase === 'gameover') {
      this.damage.update(dt);
      this.renderer.render(this.sceneMgr.scene, this.cameraMgr.camera);
      return;
    }

    // ---------- ACTIVE GAMEPLAY ----------
    const ctrl = this.controller.process(this.input);
    const hasBatt = this.battery.charge > 0.5;
    const nitroOn = this.nitro.update(dt, ctrl.nitro, hasBatt, this.save.data.upgrades.nitro);
    if (nitroOn && !this.lastNitroActive) {
      this.audio.playNitro();
    }
    this.lastNitroActive = nitroOn;

    const chargerFinder = this.worldMode === 'geo' && this.geoWorld ? this.geoWorld : this.world.roads;
    const battEmpty = this.battery.update(
      dt,
      this.physics.pos,
      Math.abs(this.physics.speed),
      nitroOn,
      this.save.data.upgrades.battery,
      chargerFinder,
      () => this.audio.playChargeTick(),
      this.physics.motorPowerW,
    );

    const physStart = performance.now();
    const hit = this.physics.step(
      dt,
      ctrl.throttle,
      ctrl.brake,
      ctrl.steer,
      nitroOn,
      this.save.data.upgrades.engine,
      this.save.data.upgrades.handling,
      this.battery.charge / 100,
    );
    this.physicsMs = this.physicsMs * 0.85 + (performance.now() - physStart) * 0.15;

    if (hit) {
      this.audio.playCrash(Math.min(1.4, hit.impactSpeed / 12));
      this.cameraMgr.addShake(Math.min(0.9, hit.impactSpeed / 14));
      const dmg = Math.round(hit.impactSpeed * 0.9);
      const added = this.score.addCollision(hit.impactSpeed * 32, hit.impactSpeed * 4);
      this.incrementDaily('daily_score', added);
      if (this.damage.applyDamage(dmg, this.physics.pos)) {
        this.finishRun('দোকান বা দেয়ালে প্রচণ্ড ধাক্কা', NEWSPAPER_HEADLINES.damage);
        return;
      }
    }

    // Update Rickshaw 3D Transform & Visuals (interpolated physics state)
    this.rickshaw.root.position.copy(this.physics.renderPos);
    this.rickshaw.root.rotation.y = this.physics.renderYaw;
    this.rickshaw.root.rotation.x = this.physics.pitchSlope;
    const onRoad = this.worldMode === 'geo' && this.geoWorld
      ? this.geoWorld.isOnRoad(this.physics.pos.x, this.physics.pos.z)
      : this.world.roads.isOnRoad(this.physics.pos.x, this.physics.pos.z);
    this.rickshaw.updateVisuals(
      dt,
      elapsed,
      this.physics.speed,
      this.physics.steerAngle,
      ctrl.brake > 0.1,
      nitroOn,
      onRoad ? 0.55 : 1.45,
      this.physics.latAccel,
      this.physics.longAccel,
      this.physics.suspensionX,
    );
    this.rickshaw.setBatteryFraction(this.battery.charge / 100);
    this.rickshaw.setHeadlights(this.save.data.settings.weather === 'evening' || this.save.data.settings.weather === 'rain');

    // Update World, Traffic, Pedestrians, Particles
    const trafficStart = performance.now();
    if (this.worldMode === 'geo' && this.geoWorld?.isReady) {
      const fwd = this.physics.getForward();
      this.geoWorld.update(dt, elapsed, this.physics.pos, fwd.x, fwd.z);
      this.geoTraffic?.update(dt, this.physics.pos, elapsed);
    } else {
      this.world.update(dt, elapsed, this.physics.pos);
      this.traffic.update(dt, this.physics.pos, this.world.greenAxis);
    }
    this.trafficMs = this.trafficMs * 0.85 + (performance.now() - trafficStart) * 0.15;
    this.pedestrians.update(dt, this.physics.pos);
    this.passengerSystem.update(dt, elapsed, this.physics.pos, this.physics.yaw, this.physics.speed);
    this.updateChargingSession(dt);
    this.updateInteractionTriggers(elapsed);
    this.damage.update(dt);
    this.sceneMgr.update(dt, this.physics.pos);

    // Check collisions with Traffic Vehicles
    const px = this.physics.pos.x;
    const pz = this.physics.pos.z;
    if (this.physics.pos.y < 1.8 || this.worldMode === 'geo') {
      for (const u of this.activeTrafficUnits()) {
        if (u.hitCooldown > 0) continue;
        if (Math.abs(u.mesh.position.y - this.physics.pos.y) > 2.6) continue;
        const ry = u.mesh.rotation.y;
        const cosY = Math.abs(Math.cos(ry));
        const sinY = Math.abs(Math.sin(ry));
        const halfX = (u.w * cosY + u.d * sinY) * 0.48 + 0.72;
        const halfZ = (u.w * sinY + u.d * cosY) * 0.48 + 0.95;
        if (Math.abs(u.mesh.position.x - px) < halfX && Math.abs(u.mesh.position.z - pz) < halfZ) {
          u.hitCooldown = 1.2;
          if (u.lethal) {
            this.audio.playCrash(1.6);
            this.cameraMgr.addShake(1.2);
            this.damage.spawnBurst(this.physics.pos, 26, 0xff2b2b);
            this.finishRun(
              u.kind === 'bus' ? 'বাসের সাথে সংঘর্ষ' : 'ট্রাকের সাথে সংঘর্ষ',
              u.kind === 'bus' ? NEWSPAPER_HEADLINES.bus : NEWSPAPER_HEADLINES.truck,
            );
            return;
          }
          // Non-lethal traffic bump -> massive National Damage score + money!
          const impact = Math.max(6, Math.abs(this.physics.speed) + u.speed * 0.4);
          const baseDmg = u.kind === 'car' ? 650 : u.kind === 'van' ? 750 : u.kind === 'cng' ? 500 : 350;
          const cash = Math.round(baseDmg * 0.14);
          const gained = this.score.addCollision(baseDmg, cash);
          this.incrementDaily('daily_score', gained);
          this.audio.playCrash(0.95);
          this.cameraMgr.addShake(0.65);
          this.hud.showToast(`💥 +${formatTaka(gained)} জাতীয় ক্ষতি! (${this.score.combo}x কম্বো)`, 1.8);

          // Bounce rickshaw & knock traffic vehicle aside
          this.physics.speed *= -0.32;
          const dx = px - u.mesh.position.x;
          const dz = pz - u.mesh.position.z;
          const d = Math.hypot(dx, dz) || 1;
          this.physics.pos.x += (dx / d) * 1.1;
          this.physics.pos.z += (dz / d) * 1.1;
          u.panicTimer = 2.0;
          u.speed = 1.5;

          if (this.damage.applyDamage(Math.min(24, impact * 1.1), this.physics.pos)) {
            this.finishRun('গাড়ির ধাক্কায় অটো বিকল', NEWSPAPER_HEADLINES.damage);
            return;
          }
        }
      }

      // Check collisions with Pedestrians (scattered / knocked back with comic damage penalty/score)
      for (const p of this.pedestrians.units) {
        if (p.hitCooldown > 0) continue;
        if (Math.abs(p.mesh.position.y - this.physics.pos.y) > 2.6) continue;
        const dx = px - p.mesh.position.x;
        const dz = pz - p.mesh.position.z;
        if (dx * dx + dz * dz < 1.35 * 1.35 && Math.abs(this.physics.speed) > 3.2) {
          p.hitCooldown = 2.0;
          p.fleeTimer = 3.0;
          const d = Math.hypot(dx, dz) || 1;
          p.dirX = -dx / d;
          p.dirZ = -dz / d;
          const gained = this.score.addCollision(220, 35);
          this.incrementDaily('daily_score', gained);
          this.audio.playCrash(0.55);
          this.damage.spawnBurst(p.mesh.position, 8, 0xff3fa4);
          if (p.kind === 'police') {
            this.hud.showToast('🚨 পুলিশ ধাক্কা! সাবধানে চালান!', 2.0);
          }
        }
      }
    }

    // Check Battery Depletion Game Over
    if (battEmpty && Math.abs(this.physics.speed) < 0.8) {
      this.finishRun('ব্যাটারির চার্জ সম্পূর্ণ শেষ', NEWSPAPER_HEADLINES.battery);
      return;
    }

    // Score, Distance & Daily progress
    const prevDist = this.score.distanceM;
    this.score.tick(dt, this.physics.speed);
    this.incrementDaily('daily_distance', this.score.distanceM - prevDist);

    // Geo navigation (real OSM graph): guidance + arrival bonus.
    this.lastNav = null;
    if (this.worldMode === 'geo' && this.geoWorld?.isReady && this.geoWorld.graph && this.geoNav.destination) {
      const nav = this.geoNav.update(this.geoWorld.graph, this.physics.pos, this.geoTraffic?.congestion);
      this.lastNav = nav;
      if (nav.arrived) {
        this.audio.playMissionComplete();
        this.score.moneyEarned += 500;
        this.incrementDaily('daily_score', 500);
        this.hud.showToast('🏁 গন্তব্যে পৌঁছেছেন! +৳৫০০ বোনাস', 4);
        this.geoNav.clear();
        this.geoWorld.clearDestination();
        this.lastNav = null;
      } else if (nav.hasDestination) {
        this.navToastTimer -= dt;
        if (this.navToastTimer <= 0) {
          this.navToastTimer = 8;
          this.hud.showToast(nav.textBn, 3.6);
        }
      }
    }

    // Check Mission Status (grid city only; geo mode is free-drive + navigation)
    const mStatus = this.worldMode === 'geo' ? 'ongoing' : this.missions.update(
      dt,
      elapsed,
      this.physics.pos,
      this.score.damageScore,
      this.score.distanceM,
      this.score.hits,
    );
    if (mStatus === 'complete') {
      this.audio.playMissionComplete();
      this.finishRun(
        `মিশন সম্পন্ন: ${this.missions.active.titleBn}`,
        `অভিনন্দন! "${this.missions.active.titleBn}" সফলভাবে জয় করলেন অটো মামা!`,
        true,
      );
      return;
    }
    if (mStatus === 'failed_time') {
      this.finishRun('নির্ধারিত সময় শেষ', NEWSPAPER_HEADLINES.time);
      return;
    }
    if (mStatus === 'failed_crash') {
      this.finishRun('ধাক্কা না লাগানোর শর্ত ভঙ্গ', NEWSPAPER_HEADLINES.damage);
      return;
    }

    // Update Engine Sound, Camera, HUD, Minimap, Periodic Snapshot
    this.audio.updateEngine(this.physics.speed, true, nitroOn, ctrl.brake > 0.1);
    this.cameraMgr.updateGameplay(
      dt,
      elapsed,
      this.physics.renderPos,
      this.physics.renderYaw,
      this.physics.speed,
      this.physics.steerAngle,
      nitroOn,
      this.input.lookBack || this.hudLookBack,
    );

    const nearestCharger = chargerFinder.findNearestCharger(px, pz);
    const relAngleRad = nearestCharger.angle + this.physics.yaw;
    const relAngleDeg = (relAngleRad * 180) / Math.PI;
    const district = getDistrictAt(px, pz);
    const districtBn = this.worldMode === 'geo' && this.geoWorld
      ? this.geoWorld.districtLabel(px, pz)
      : district.nameBn;
    const allPaxTrips = this.passengerSystem.activeTrips();
    const activePaxTrip = allPaxTrips.find((t) => t.passengerId === this.activePassengerId) ?? allPaxTrips[0] ?? null;
    let missionText = '';
    if (activePaxTrip) {
      const remM = this.worldMode === 'geo' && this.lastNav?.hasDestination && this.activePassengerId === activePaxTrip.passengerId
        ? this.lastNav.remainingM
        : Math.hypot(activePaxTrip.destX - px, activePaxTrip.destZ - pz);
      const byDist = [...allPaxTrips].sort((a, b) =>
        Math.hypot(a.destX - px, a.destZ - pz) - Math.hypot(b.destX - px, b.destZ - pz));
      const nextTrip = byDist.find((t) => t.passengerId !== activePaxTrip.passengerId);
      missionText = `🧍 ${activePaxTrip.destNameBn} • ${Math.round(remM)}মি • ৳${activePaxTrip.fare}`
        + (nextTrip ? ` • পরবর্তী: ${nextTrip.destNameBn}` : '');
    } else if (this.worldMode === 'geo') {
      missionText = this.lastNav?.hasDestination ? `🧭 ${Math.round(this.lastNav.remainingM)}মি` : '';
    } else {
      missionText = this.missions.getStatusTextBn(this.score.damageScore, this.score.distanceM);
    }

    this.hud.update(dt, {
      score: this.score.damageScore,
      money: this.save.data.money + this.score.moneyEarned,
      speedKmh: this.physics.speed * 3.6,
      battery: this.battery.charge,
      batteryLow: this.battery.isLow,
      charging: this.battery.isCharging,
      integrity: this.damage.integrity,
      nitro: this.nitro.energy,
      bombCooldown: this.nitro.soundBombCooldown,
      chargerDist: nearestCharger.distance,
      chargerRelAngleDeg: relAngleDeg,
      districtBn,
      missionText,
      fps: this.loop.fps,
      showFps: this.save.data.settings.showFps,
      paxCount: this.passengerSystem.occupancy().onboard,
    });

    if (this.worldMode === 'geo' && this.geoWorld?.isReady && this.geoWorld.graph) {
      this.minimap.renderGeo(
        px, pz, this.physics.yaw,
        this.geoWorld.graph,
        this.geoTraffic?.congestion ?? new Map(),
        this.geoTraffic?.units ?? [],
        this.geoWorld.chargers,
        this.geoNav.destination,
        this.geoNav.getRouteEdgeIds(),
        this.passengerDestMarks(),
      );
    } else {
      this.minimap.render(
        px, pz, this.physics.yaw, this.traffic.units,
        this.passengerGridTarget ?? this.gridNavTarget ?? this.missions.getCurrentTarget(),
        this.passengerDestMarks(),
      );
    }
    this.updateDebugPanel(dt);

    this.sessionSaveTimer += dt;
    if (this.sessionSaveTimer >= 3.0) {
      this.sessionSaveTimer = 0;
      this.saveSessionSnapshot();
    }

    // Update cascaded shadow maps (official Three.js CSM)
    this.renderer.updateShadows?.(this.cameraMgr.camera, this.sceneMgr.sun);

    this.renderer.render(this.sceneMgr.scene, this.cameraMgr.camera);
  }
}
