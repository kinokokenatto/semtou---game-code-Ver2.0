// NEON STRIKE 8P - Unity C# port (single-file prototype)
// Target: Unity 2021.3 LTS or newer. Built-in UnityEngine only.
// Attach this component to an empty GameObject in a 3D scene and press Play.
// This is a native Unity gameplay reimplementation, not a mechanical HTML-to-C# syntax translation.

using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

public sealed class NeonStrike8P : MonoBehaviour
{
    private enum GameMode { CpuBattle, Tutorial, Practice, BossBattle, Online }
    private enum RunState { Menu, Playing, Paused, Result }
    private enum CombatStyle { Melee, Guns }
    private enum StageId { Neon, Sky, Magma, Void }
    private enum ItemKind { Health, Shield, Speed, Rapid, Damage, Rocket, Super, GrenadeBox }

    [Serializable]
    private sealed class WeaponData
    {
        public string Name;
        public int Magazine;
        public int Reserve;
        public int Damage;
        public float Rate;
        public float Reload;
        public float Spread;
        public int Pellets;
        public float Range;
        public bool Rocket;
        public WeaponData(string name, int mag, int reserve, int damage, float rate, float reload, float spread, int pellets, float range, bool rocket)
        {
            Name = name; Magazine = mag; Reserve = reserve; Damage = damage; Rate = rate;
            Reload = reload; Spread = spread; Pellets = pellets; Range = range; Rocket = rocket;
        }
    }

    private sealed class Fighter
    {
        public string Name;
        public GameObject Root;
        public int Hp;
        public int MaxHp;
        public int Score;
        public int Kills;
        public int Team = -1;
        public bool Alive = true;
        public bool IsPlayer;
        public bool IsBoss;
        public bool IsDummy;
        public float Respawn;
        public float AttackTimer;
        public float ThinkTimer;
        public float Strafe = 1f;
        public Vector3 Destination;
        public Color Tint;
    }

    private sealed class Projectile
    {
        public GameObject Object;
        public Vector3 Velocity;
        public float Life;
        public float Damage;
        public bool Grenade;
        public bool Rocket;
        public bool Enemy;
    }

    private sealed class Pickup
    {
        public GameObject Object;
        public ItemKind Kind;
        public float Phase;
    }

    private sealed class StageData
    {
        public string Name;
        public Color Background;
        public Color Floor;
        public Color Grid;
        public Color Accent;
        public bool Unlocked;
        public string Requirement;
    }

    private static readonly Color[] CpuColors = {
        new Color(1f,.18f,.34f), new Color(1f,.48f,.16f), new Color(1f,.86f,.2f),
        new Color(.18f,.88f,.55f), new Color(1f,.25f,.72f), new Color(.35f,.5f,1f), new Color(.68f,.35f,1f)
    };
    private static readonly Color[] TeamColors = { new Color(.18f,.72f,1f), new Color(1f,.25f,.38f), new Color(.25f,.9f,.55f), new Color(1f,.8f,.22f) };
    private readonly WeaponData[] weapons = {
        new WeaponData("アサルトライフル",40,160,22,.12f,1.25f,.012f,1,85f,false),
        new WeaponData("パルスショットガン",8,48,13,.72f,1.55f,.075f,8,34f,false),
        new WeaponData("ロケットランチャー",4,20,95,1.05f,1.8f,.006f,1,70f,true)
    };

    private RunState state = RunState.Menu;
    private GameMode selectedMode = GameMode.CpuBattle;
    private CombatStyle combatStyle = CombatStyle.Melee;
    private StageId selectedStage = StageId.Neon;
    private int cpuCount = 5;
    private int cpuLevel = 5;
    private int matchMinutes = 5;
    private int scoreLimit = 1000;
    private int teamRule = 0; // 0 FFA, 1 duel, 2 teams x2, 3 teams x4
    private int playerTeam = 0;
    private int selectedSkin = 0;
    private bool showCommands;
    private bool showSettings;
    private bool isOverdrive;

    private Camera playerCamera;
    private CharacterController playerController;
    private GameObject worldRoot;
    private GameObject playerRoot;
    private GameObject coreObject;
    private readonly List<Fighter> bots = new List<Fighter>();
    private readonly List<Projectile> projectiles = new List<Projectile>();
    private readonly List<Pickup> pickups = new List<Pickup>();
    private readonly List<Bounds> solidObstacles = new List<Bounds>();
    private readonly int[] ammo = { 40, 8, 4 };
    private readonly int[] reserve = { 160, 48, 20 };

    private float yaw;
    private float pitch;
    private float verticalSpeed;
    private float fireCooldown;
    private float reloadTimer;
    private float punchCooldown;
    private float kickCooldown;
    private float guardStartedAt = -99f;
    private float respawnTimer;
    private float matchElapsed;
    private float itemSpawnTimer = 8f;
    private float eventTimer = 42f;
    private float toastTimer;
    private float speedBoost;
    private float rapidBoost;
    private float damageBoost;
    private float cameraShake;
    private float comboWindow;
    private int comboCount;
    private int currentWeapon;
    private int hp = 100;
    private int shield;
    private int score;
    private int kills;
    private int grenades = 2;
    private float superGauge;
    private bool guarding;
    private bool jumpLocked;
    private string toastText = "";
    private string resultTitle = "";
    private string resultText = "";
    private string networkNotice = "C#版のオンライン対戦にはUnity用の通信基盤が別途必要です。";
    private string playerName = "プレイヤー";
    private Vector2 menuScroll;
    private Vector2 commandScroll;
    private float nextShotTime;
    private float nextGrenadeSupply;
    private int stageWins;
    private int stageKills;
    private int bossClears;
    private int totalWins;
    private int totalKills;

    private StageData CurrentStage
    {
        get
        {
            switch (selectedStage)
            {
                case StageId.Sky: return new StageData { Name = "天空聖域", Background = new Color(.06f,.13f,.28f), Floor = new Color(.48f,.66f,.78f), Grid = new Color(.35f,.8f,1f), Accent = new Color(.35f,.8f,1f), Unlocked = true, Requirement = "CPU対戦で3勝" };
                case StageId.Magma: return new StageData { Name = "溶岩炉心", Background = new Color(.19f,.035f,.05f), Floor = new Color(.34f,.2f,.19f), Grid = new Color(1f,.34f,.12f), Accent = new Color(1f,.22f,.08f), Unlocked = true, Requirement = "CPUを累計20体撃破" };
                case StageId.Void: return new StageData { Name = "虚空神殿", Background = new Color(.055f,.025f,.14f), Floor = new Color(.25f,.22f,.37f), Grid = new Color(.65f,.35f,1f), Accent = new Color(.72f,.3f,1f), Unlocked = true, Requirement = "累計5勝・30撃破・ボス撃破" };
                default: return new StageData { Name = "ネオン・シティ", Background = new Color(.025f,.07f,.12f), Floor = new Color(.35f,.48f,.58f), Grid = new Color(.12f,.55f,.68f), Accent = new Color(.12f,.65f,1f), Unlocked = true, Requirement = "最初から選択可能" };
            }
        }
    }

    private float SkinAttack { get { return selectedSkin == 1 ? 1.15f : selectedSkin == 2 ? .95f : selectedSkin == 3 ? 1.05f : selectedSkin == 4 ? 1.05f : 1f; } }
    private float SkinDefense { get { return selectedSkin == 1 ? .95f : selectedSkin == 2 ? .95f : selectedSkin == 3 ? 1.2f : 1f; } }
    private float SkinSpeed { get { return selectedSkin == 2 ? 1.15f : selectedSkin == 3 ? .9f : selectedSkin == 4 ? 1.05f : 1f; } }
    private Color SkinColor { get { return selectedSkin == 1 ? new Color(1f,.12f,.28f) : selectedSkin == 2 ? new Color(.05f,1f,.48f) : selectedSkin == 3 ? new Color(1f,.82f,.05f) : selectedSkin == 4 ? new Color(.72f,.18f,1f) : new Color(.05f,.9f,1f); } }

    private void Awake()
    {
        Application.targetFrameRate = 120;
        Cursor.visible = true;
        Cursor.lockState = CursorLockMode.None;
        stageWins = PlayerPrefs.GetInt("NS8_stageWins", 0);
        stageKills = PlayerPrefs.GetInt("NS8_stageKills", 0);
        bossClears = PlayerPrefs.GetInt("NS8_bossClears", 0);
        totalWins = PlayerPrefs.GetInt("NS8_totalWins", 0);
        totalKills = PlayerPrefs.GetInt("NS8_totalKills", 0);
        selectedSkin = Mathf.Clamp(PlayerPrefs.GetInt("NS8_skin", 0), 0, 4);
    }

    private void Update()
    {
        if (state != RunState.Playing) return;
        float dt = Mathf.Min(Time.deltaTime, .05f);
        if (Input.GetKeyDown(KeyCode.Escape)) { PauseGame(); return; }
        if (showCommands) { if (Input.GetKeyDown(KeyCode.Z)) showCommands = false; return; }

        UpdateLook();
        UpdatePlayerMovement(dt);
        UpdateCombat(dt);
        UpdateBots(dt);
        UpdateProjectiles(dt);
        UpdatePickups(dt);
        UpdateEvents(dt);
        UpdateMatchClock(dt);
        UpdateRespawn(dt);
        UpdateToast(dt);
        if (Input.GetKeyDown(KeyCode.Z)) showCommands = true;
    }

    private void OnDisable()
    {
        Cursor.lockState = CursorLockMode.None;
        Cursor.visible = true;
    }

    private void OnGUI()
    {
        DrawBackdrop();
        if (state == RunState.Menu) DrawMenu();
        else
        {
            DrawHud();
            if (state == RunState.Paused) DrawPause();
            if (state == RunState.Result) DrawResult();
            if (showCommands) DrawCommands();
        }
    }

    private void DrawBackdrop()
    {
        if (state != RunState.Menu && state != RunState.Paused && state != RunState.Result) return;
        GUI.color = new Color(.015f,.035f,.07f,.92f);
        GUI.DrawTexture(new Rect(0,0,Screen.width,Screen.height), Texture2D.whiteTexture);
        GUI.color = Color.white;
    }

    private void DrawMenu()
    {
        float width = Mathf.Min(1020, Screen.width - 28);
        Rect area = new Rect((Screen.width-width)*.5f, 12, width, Screen.height-24);
        GUILayout.BeginArea(area, GUI.skin.box);
        menuScroll = GUILayout.BeginScrollView(menuScroll);
        GUILayout.Space(4);
        CenterLabel("NEON STRIKE 8P", 34, new Color(.35f,.93f,1f));
        CenterLabel("3D 格闘 ＆ 銃器アリーナ ／ Unity C# EDITION", 13, new Color(.68f,.82f,.93f));
        GUILayout.Space(8);
        CenterLabel("戦場へ。戦況を変えろ。", 20, Color.white);
        CenterLabel("最大8人規模のアリーナ設計をベースに、3D戦闘・CPU・アイテム・必殺技をUnity向けに再構成。", 11, new Color(.7f,.8f,.9f));
        GUILayout.Space(12);
        GUILayout.Label("01 ／ 対戦モード", HeaderStyle());
        GUILayout.BeginHorizontal();
        ModeButton("⚔ CPU対戦", GameMode.CpuBattle);
        ModeButton("🎯 チュートリアル", GameMode.Tutorial);
        ModeButton("🧪 練習", GameMode.Practice);
        ModeButton("👹 ボス戦", GameMode.BossBattle);
        GUILayout.EndHorizontal();
        GUILayout.BeginHorizontal();
        ModeButton("🌐 オンライン", GameMode.Online);
        GUILayout.FlexibleSpace();
        GUILayout.EndHorizontal();
        if (selectedMode == GameMode.Online)
        {
            GUILayout.Space(8);
            GUILayout.Label(networkNotice, WrapStyle());
            GUILayout.Label("元HTMLのPeerJS(WebRTC)接続はC#へ直接移植できません。Unity Relay + Netcode for GameObjects等の接続サービスを追加する必要があります。", WrapStyle());
        }
        GUILayout.Space(10);
        GUILayout.BeginHorizontal();
        GUILayout.BeginVertical(GUI.skin.box, GUILayout.Width(width*.49f));
        GUILayout.Label("02 ／ 対戦設定", HeaderStyle());
        if (selectedMode == GameMode.CpuBattle || selectedMode == GameMode.BossBattle)
        {
            GUILayout.Label("CPU人数：" + cpuCount + "人"); cpuCount = Mathf.RoundToInt(GUILayout.HorizontalSlider(cpuCount, 1, 7));
            GUILayout.Label("CPUの強さ：レベル " + cpuLevel + " / 11"); cpuLevel = Mathf.RoundToInt(GUILayout.HorizontalSlider(cpuLevel, 1, 11));
            GUILayout.Label("対戦ルール");
            teamRule = GUILayout.SelectionGrid(teamRule, new[] { "個人戦", "タイマン", "2チーム", "4チーム" }, 2);
            if (teamRule >= 2)
            {
                GUILayout.Label("自分のチーム");
                playerTeam = GUILayout.SelectionGrid(playerTeam, teamRule == 2 ? new[] { "青", "赤" } : new[] { "青", "赤", "緑", "黄" }, teamRule == 2 ? 2 : 4);
            }
        }
        else GUILayout.Label("このモードではCPU人数設定を使用しません。");
        GUILayout.Space(5);
        GUILayout.Label("試合時間");
        matchMinutes = GUILayout.SelectionGrid(matchMinutes == 3 ? 0 : matchMinutes == 5 ? 1 : matchMinutes == 10 ? 2 : 3, new[] { "3分", "5分", "10分", "無制限" }, 4);
        matchMinutes = matchMinutes == 0 ? 3 : matchMinutes == 1 ? 5 : matchMinutes == 2 ? 10 : 0;
        GUILayout.Label("得点目標");
        int scoreIndex = scoreLimit == 500 ? 0 : scoreLimit == 1000 ? 1 : scoreLimit == 1500 ? 2 : scoreLimit == 2500 ? 3 : 4;
        scoreIndex = GUILayout.SelectionGrid(scoreIndex, new[] { "500", "1,000", "1,500", "2,500", "なし" }, 5);
        scoreLimit = scoreIndex == 0 ? 500 : scoreIndex == 1 ? 1000 : scoreIndex == 2 ? 1500 : scoreIndex == 3 ? 2500 : 0;
        GUILayout.EndVertical();

        GUILayout.BeginVertical(GUI.skin.box);
        GUILayout.Label("03 ／ ステージ・スキン", HeaderStyle());
        DrawStageSelector();
        GUILayout.Space(8);
        GUILayout.Label("プレイヤースキン（戦闘性能に反映）");
        string[] skinNames = { "ネオンシアン", "クリムゾン", "エメラルド", "インペリアルゴールド", "ヴォイドパープル" };
        string[] skinConditions = { "初期装備", "累計5撃破", "累計2勝", "累計5勝", "Z技15回（簡易版では累計15回の必殺技使用）" };
        for (int i = 0; i < skinNames.Length; i++)
        {
            bool unlocked = IsSkinUnlocked(i);
            GUI.enabled = unlocked;
            if (GUILayout.Toggle(selectedSkin == i, skinNames[i] + (unlocked ? "" : "  🔒 " + skinConditions[i]), GUI.skin.button))
            {
                selectedSkin = i;
                PlayerPrefs.SetInt("NS8_skin", selectedSkin);
            }
            GUI.enabled = true;
        }
        GUILayout.Space(5);
        GUILayout.Label("勝利 " + totalWins + " ／ 累計撃破 " + totalKills + " ／ ボス撃破 " + bossClears, WrapStyle());
        GUILayout.Label("使用中性能：攻撃 " + Mathf.RoundToInt((SkinAttack-1)*100) + "% ／ 防御 " + Mathf.RoundToInt((SkinDefense-1)*100) + "% ／ 速度 " + Mathf.RoundToInt((SkinSpeed-1)*100) + "%", WrapStyle());
        GUILayout.Label("効果音：Unity版では未移植（ゲーム進行・3D描画には影響しません）", WrapStyle());
        GUILayout.EndVertical();
        GUILayout.EndHorizontal();

        GUILayout.Space(10);
        GUI.enabled = selectedMode != GameMode.Online;
        if (GUILayout.Button("▶ 対戦開始", GUILayout.Height(44))) StartMatch();
        GUI.enabled = true;
        GUILayout.Space(5);
        GUILayout.Label("操作：WASD 移動 / マウス 視点 / 左クリック パンチ・射撃 / 右クリック キック / E ガード / C 格闘・銃器 / SPACE ジャンプ / SHIFT ダッシュ / 1〜3 武器 / R リロード / G 手榴弾 / Q 必殺技 / ESC 一時停止", WrapStyle());
        GUILayout.Label("注意：このC#版はUnity用の再実装です。元HTMLのUI細部、PeerJSオンライン通信、ブラウザlocalStorage・タッチUIはそのまま移植されていません。", WrapStyle());
        GUILayout.EndScrollView();
        GUILayout.EndArea();
    }

    private void DrawStageSelector()
    {
        GUILayout.BeginHorizontal();
        StageButton(StageId.Neon, "🌃 ネオン・シティ", true);
        StageButton(StageId.Sky, "☁ 天空聖域", stageWins >= 3);
        GUILayout.EndHorizontal();
        GUILayout.BeginHorizontal();
        StageButton(StageId.Magma, "🌋 溶岩炉心", stageKills >= 20);
        StageButton(StageId.Void, "🌌 虚空神殿", stageWins >= 5 && stageKills >= 30 && bossClears >= 1);
        GUILayout.EndHorizontal();
    }

    private void StageButton(StageId id, string label, bool unlocked)
    {
        GUI.enabled = unlocked;
        if (GUILayout.Toggle(selectedStage == id, label + (unlocked ? "" : " 🔒"), GUI.skin.button)) selectedStage = id;
        GUI.enabled = true;
    }

    private void ModeButton(string label, GameMode mode)
    {
        bool active = selectedMode == mode;
        GUI.backgroundColor = active ? new Color(.1f,.62f,.83f) : new Color(.09f,.15f,.23f);
        if (GUILayout.Button((active ? "◆ " : "") + label, GUILayout.Height(34))) selectedMode = mode;
        GUI.backgroundColor = Color.white;
    }

    private void CenterLabel(string text, int size, Color color)
    {
        GUIStyle style = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontSize = size, fontStyle = FontStyle.Bold, wordWrap = true };
        style.normal.textColor = color;
        GUILayout.Label(text, style, GUILayout.ExpandWidth(true));
    }

    private GUIStyle HeaderStyle()
    {
        GUIStyle s = new GUIStyle(GUI.skin.label) { fontSize = 15, fontStyle = FontStyle.Bold };
        s.normal.textColor = new Color(.35f,.9f,1f);
        return s;
    }

    private GUIStyle WrapStyle()
    {
        return new GUIStyle(GUI.skin.label) { wordWrap = true, fontSize = 11 };
    }

    private bool IsSkinUnlocked(int id)
    {
        if (id == 0) return true;
        if (id == 1) return totalKills >= 5;
        if (id == 2) return totalWins >= 2;
        if (id == 3) return totalWins >= 5;
        return PlayerPrefs.GetInt("NS8_superUses", 0) >= 15;
    }

    private void StartMatch()
    {
        if (selectedMode == GameMode.Online) { ShowToast("オンライン対戦は別途Unity通信サービスの設定が必要です。", 5f); return; }
        CleanupWorld();
        state = RunState.Playing;
        matchElapsed = 0;
        hp = 100; shield = 0; score = 0; kills = 0; grenades = 2; superGauge = 0;
        currentWeapon = 0; combatStyle = CombatStyle.Melee;
        for (int i = 0; i < weapons.Length; i++) { ammo[i] = weapons[i].Magazine; reserve[i] = weapons[i].Reserve; }
        speedBoost = rapidBoost = damageBoost = 0;
        itemSpawnTimer = 7; eventTimer = 42; isOverdrive = false;
        fireCooldown = reloadTimer = punchCooldown = kickCooldown = 0;
        yaw = 0; pitch = 0; verticalSpeed = 0; comboWindow = 0; comboCount = 0;
        guarding = false; showCommands = false; respawnTimer = 0;
        Cursor.lockState = CursorLockMode.Locked; Cursor.visible = false;
        CreateWorld();
        CreatePlayer();
        SpawnModeCharacters();
        UpdateToast("WASDで移動。Cで格闘・銃器を切り替えよう。", 4f);
    }

    private void CreateWorld()
    {
        worldRoot = new GameObject("NEON_STRIKE_WORLD");
        CreateArena();
    }

    private void CleanupWorld()
    {
        Cursor.lockState = CursorLockMode.None; Cursor.visible = true;
        if (worldRoot != null) Destroy(worldRoot);
        if (playerCamera != null) Destroy(playerCamera.gameObject);
        if (playerRoot != null) Destroy(playerRoot);
        bots.Clear(); projectiles.Clear(); pickups.Clear(); solidObstacles.Clear();
        playerCamera = null; playerController = null; playerRoot = null; coreObject = null;
    }

    private Material MakeMaterial(Color color, Color emission, float metallic = .35f, float smoothness = .45f)
    {
        Shader shader = Shader.Find("Universal Render Pipeline/Lit");
        if (shader == null) shader = Shader.Find("Standard");
        Material m = new Material(shader);
        m.color = color;
        m.SetFloat("_Metallic", metallic);
        m.SetFloat("_Glossiness", smoothness);
        if (m.HasProperty("_EmissionColor")) { m.EnableKeyword("_EMISSION"); m.SetColor("_EmissionColor", emission); }
        return m;
    }

    private GameObject MakePrimitive(PrimitiveType type, string name, Vector3 position, Vector3 scale, Material material, Transform parent = null, bool collider = true)
    {
        GameObject go = GameObject.CreatePrimitive(type);
        go.name = name;
        if (parent != null)
        {
            go.transform.SetParent(parent, false);
            go.transform.localPosition = position;
            go.transform.localScale = scale;
        }
        else
        {
            go.transform.position = position;
            go.transform.localScale = scale;
            if (worldRoot != null) go.transform.SetParent(worldRoot.transform, true);
        }
        Renderer r = go.GetComponent<Renderer>(); if (r != null) r.sharedMaterial = material;
        if (!collider)
        {
            Collider c = go.GetComponent<Collider>(); if (c != null) Destroy(c);
        }
        return go;
    }

    private void CreateArena()
    {
        StageData stage = CurrentStage;
        Camera.main?.gameObject.SetActive(false);
        RenderSettings.ambientLight = new Color(.32f,.4f,.52f);
        RenderSettings.fog = true; RenderSettings.fogColor = stage.Background; RenderSettings.fogDensity = .004f;
        Material floorMat = MakeMaterial(stage.Floor, Color.black, .25f, .6f);
        Material wallMat = MakeMaterial(new Color(.035f,.09f,.16f), stage.Accent*.18f, .65f, .65f);
        Material accentMat = MakeMaterial(stage.Accent, stage.Accent*.85f, .55f, .8f);
        MakePrimitive(PrimitiveType.Cube, "ArenaFloor", new Vector3(0,-.55f,0), new Vector3(100,1,100), floorMat);
        // Neon floor grid using thin emissive bars.
        Material gridMat = MakeMaterial(stage.Grid, stage.Grid*.65f, .2f, .8f);
        for (int i = -50; i <= 50; i += 5)
        {
            MakePrimitive(PrimitiveType.Cube, "GridX", new Vector3(i,.006f,0), new Vector3(.035f,.015f,100), gridMat, null, false);
            MakePrimitive(PrimitiveType.Cube, "GridZ", new Vector3(0,.008f,i), new Vector3(100,.015f,.035f), gridMat, null, false);
        }
        MakePrimitive(PrimitiveType.Cube, "NorthWall", new Vector3(0,4,49), new Vector3(100,8,1.5f), wallMat);
        MakePrimitive(PrimitiveType.Cube, "SouthWall", new Vector3(0,4,-49), new Vector3(100,8,1.5f), wallMat);
        MakePrimitive(PrimitiveType.Cube, "EastWall", new Vector3(49,4,0), new Vector3(1.5f,8,100), wallMat);
        MakePrimitive(PrimitiveType.Cube, "WestWall", new Vector3(-49,4,0), new Vector3(1.5f,8,100), wallMat);
        for (int i = 0; i < 12; i++)
        {
            float a = i * Mathf.PI * 2f / 12f;
            float radius = UnityEngine.Random.Range(16f,35f);
            Vector3 p = new Vector3(Mathf.Cos(a)*radius, 0, Mathf.Sin(a)*radius);
            float sx = UnityEngine.Random.Range(2.2f,4.5f), sz = UnityEngine.Random.Range(2.2f,4.5f), h = UnityEngine.Random.Range(2.5f,5.7f);
            Material blockMat = MakeMaterial(i%3==0 ? new Color(.04f,.25f,.34f) : i%3==1 ? new Color(.16f,.15f,.32f) : new Color(.1f,.22f,.31f), i%3==0 ? stage.Accent*.22f : Color.black);
            GameObject block = MakePrimitive(PrimitiveType.Cube, "NeonCover_"+i, p+Vector3.up*h*.5f, new Vector3(sx,h,sz), blockMat);
            solidObstacles.Add(new Bounds(block.transform.position, block.transform.localScale));
            GameObject beacon = new GameObject("CoverGlow_"+i); beacon.transform.SetParent(worldRoot.transform); Light light = beacon.AddComponent<Light>(); light.type = LightType.Point; light.color = stage.Accent; light.intensity = 3.5f; light.range = 10; beacon.transform.position = p+Vector3.up*(h+1f);
        }
        coreObject = MakePrimitive(PrimitiveType.Sphere, "EnergyCore", new Vector3(0,5,0), new Vector3(2.6f,2.6f,2.6f), accentMat, null, false);
        GameObject coreRing = MakePrimitive(PrimitiveType.Cylinder, "CoreRing", new Vector3(0,.12f,0), new Vector3(7,.08f,7), accentMat, null, false);
        Light coreLight = coreObject.AddComponent<Light>(); coreLight.type = LightType.Point; coreLight.color = stage.Accent; coreLight.intensity = 7; coreLight.range = 23;
        if (selectedStage == StageId.Sky || selectedStage == StageId.Magma || selectedStage == StageId.Void)
        {
            for (int i = 0; i < 6; i++)
            {
                float a = i*Mathf.PI/3f; Vector3 p = new Vector3(Mathf.Cos(a)*39, 3, Mathf.Sin(a)*39);
                PrimitiveType type = PrimitiveType.Cylinder;
                GameObject decor = MakePrimitive(type, "StageLandmark_"+i, p, new Vector3(2, selectedStage==StageId.Magma?5:8, 2), accentMat, null, false);
                decor.transform.rotation = Quaternion.Euler(0, i*60, selectedStage == StageId.Void ? 18 : 0);
            }
        }
        CreateLighting(stage.Accent);
    }

    private void CreateLighting(Color accent)
    {
        GameObject keyObj = new GameObject("ArenaKeyLight"); keyObj.transform.SetParent(worldRoot.transform);
        Light key = keyObj.AddComponent<Light>(); key.type = LightType.Directional; key.intensity = 1.25f; key.color = new Color(1f,.84f,.72f); keyObj.transform.rotation = Quaternion.Euler(48,-32,0);
        GameObject fillObj = new GameObject("ArenaFillLight"); fillObj.transform.SetParent(worldRoot.transform); fillObj.transform.position = new Vector3(0,13,0);
        Light fill = fillObj.AddComponent<Light>(); fill.type = LightType.Point; fill.intensity = 4.5f; fill.range = 80; fill.color = accent;
    }

    private void CreatePlayer()
    {
        playerRoot = new GameObject("LocalPlayer");
        playerRoot.transform.position = Vector3.zero;
        playerController = playerRoot.AddComponent<CharacterController>();
        playerController.height = 1.8f; playerController.radius = .42f; playerController.center = new Vector3(0,.9f,0); playerController.stepOffset = .35f; playerController.slopeLimit = 45;
        playerCamera = new GameObject("FirstPersonCamera").AddComponent<Camera>();
        playerCamera.transform.SetParent(playerRoot.transform);
        playerCamera.transform.localPosition = new Vector3(0,1.62f,0);
        playerCamera.fieldOfView = 76; playerCamera.nearClipPlane = .08f; playerCamera.farClipPlane = 180;
        playerCamera.backgroundColor = CurrentStage.Background;
        playerCamera.clearFlags = CameraClearFlags.SolidColor;
        playerCamera.gameObject.AddComponent<AudioListener>();
        // Small first-person weapon/arm model.
        Material armMat = MakeMaterial(new Color(.12f,.2f,.3f), SkinColor*.18f, .65f, .55f);
        Material gloveMat = MakeMaterial(new Color(1f,.55f,.18f), new Color(.4f,.1f,.02f), .3f, .65f);
        MakePrimitive(PrimitiveType.Cube, "ViewArm", new Vector3(.38f,-.48f,-.72f), new Vector3(.19f,.42f,.2f), armMat, playerCamera.transform, false);
        MakePrimitive(PrimitiveType.Sphere, "ViewGlove", new Vector3(.38f,-.27f,-.85f), new Vector3(.25f,.22f,.25f), gloveMat, playerCamera.transform, false);
    }

    private void SpawnModeCharacters()
    {
        if (selectedMode == GameMode.Practice || selectedMode == GameMode.Tutorial)
        {
            int count = selectedMode == GameMode.Tutorial ? 1 : 5;
            for (int i = 0; i < count; i++) SpawnBot("練習ターゲット " + (i+1), i, false, true);
            return;
        }
        if (selectedMode == GameMode.BossBattle)
        {
            SpawnBot("アリーナボス", 0, true, false);
            int normalCount = Mathf.Clamp(cpuCount-1, 0, 6);
            for (int i = 0; i < normalCount; i++) SpawnBot("CPU・"+(i+1), i, false, false);
            return;
        }
        int amount = teamRule == 1 ? 1 : cpuCount;
        for (int i = 0; i < amount; i++) SpawnBot("CPU・"+(i+1), i, false, false);
    }

    private Fighter SpawnBot(string name, int index, bool boss, bool dummy)
    {
        Color color = boss ? new Color(1f,.16f,.36f) : dummy ? new Color(.55f,.62f,.68f) : CpuColors[index%CpuColors.Length];
        GameObject root = new GameObject(name);
        root.transform.SetParent(worldRoot.transform);
        root.transform.position = FindOpenPosition();
        float s = boss ? 1.75f : 1f;
        Material armor = MakeMaterial(color, color*.22f, .4f, .55f);
        Material dark = MakeMaterial(new Color(.08f,.13f,.2f), new Color(.03f,.08f,.14f), .6f, .45f);
        GameObject body = MakePrimitive(PrimitiveType.Cylinder, name+"_Body", new Vector3(0,.95f*s,0), new Vector3(.78f*s,1.18f*s,.78f*s), armor, root.transform);
        GameObject head = MakePrimitive(PrimitiveType.Sphere, name+"_Head", new Vector3(0,1.78f*s,0), new Vector3(.58f*s,.58f*s,.58f*s), dark, root.transform);
        GameObject visor = MakePrimitive(PrimitiveType.Cube, name+"_Visor", new Vector3(0,1.8f*s,.28f*s), new Vector3(.45f*s,.12f*s,.12f*s), MakeMaterial(new Color(.25f,.95f,1f), new Color(.1f,.8f,1f)), root.transform, false);
        for (int side = -1; side <= 1; side += 2)
        {
            MakePrimitive(PrimitiveType.Cube, name+"_Arm", new Vector3(side*.48f*s,1.03f*s,0), new Vector3(.2f*s,.7f*s,.24f*s), armor, root.transform);
            MakePrimitive(PrimitiveType.Cube, name+"_Leg", new Vector3(side*.2f*s,.34f*s,0), new Vector3(.23f*s,.64f*s,.3f*s), dark, root.transform);
        }
        Fighter fighter = new Fighter { Name = name, Root = root, Hp = boss ? 950 : dummy ? 1 : 100, MaxHp = boss ? 950 : dummy ? 1 : 100, IsBoss = boss, IsDummy = dummy, Tint = color, AttackTimer = UnityEngine.Random.Range(.5f,2f), ThinkTimer = 1f, Strafe = UnityEngine.Random.value < .5f ? -1 : 1, Destination = FindOpenPosition() };
        if (teamRule >= 2 && selectedMode == GameMode.CpuBattle)
        {
            int teams = teamRule == 2 ? 2 : 4;
            fighter.Team = (index+1) % teams;
            GameObject ring = MakePrimitive(PrimitiveType.Cylinder, name+"_TeamMarker", new Vector3(0,.08f,0), new Vector3(1.35f,.07f,1.35f), MakeMaterial(TeamColors[fighter.Team], TeamColors[fighter.Team]), root.transform, false);
        }
        bots.Add(fighter);
        return fighter;
    }


    private Fighter FindFighterFromCollider(Collider collider)
    {
        if (collider == null) return null;
        Transform current = collider.transform;
        while (current != null)
        {
            for (int i = 0; i < bots.Count; i++)
                if (bots[i].Root != null && bots[i].Root.transform == current) return bots[i];
            current = current.parent;
        }
        return null;
    }

    private Vector3 FindOpenPosition()
    {
        for (int tries = 0; tries < 100; tries++)
        {
            Vector3 p = new Vector3(UnityEngine.Random.Range(-38f,38f),0,UnityEngine.Random.Range(-38f,38f));
            bool blocked = false;
            for (int i = 0; i < solidObstacles.Count; i++)
            {
                Bounds b = solidObstacles[i]; b.Expand(new Vector3(2,0,2));
                if (b.Contains(new Vector3(p.x,b.center.y,p.z))) { blocked = true; break; }
            }
            if (!blocked && (playerRoot == null || Vector3.Distance(p, playerRoot.transform.position) > 5f)) return p;
        }
        return new Vector3(0,0,0);
    }

    private void UpdateLook()
    {
        if (playerCamera == null) return;
        yaw += Input.GetAxis("Mouse X") * 2.25f;
        pitch -= Input.GetAxis("Mouse Y") * 2.1f;
        pitch = Mathf.Clamp(pitch, -82f, 82f);
        playerRoot.transform.rotation = Quaternion.Euler(0,yaw,0);
        playerCamera.transform.localRotation = Quaternion.Euler(pitch,0,0);
    }

    private void UpdatePlayerMovement(float dt)
    {
        if (playerController == null || !playerController.enabled) return;
        Vector3 input = new Vector3(Input.GetAxisRaw("Horizontal"),0,Input.GetAxisRaw("Vertical"));
        input = Vector3.ClampMagnitude(input,1f);
        float baseSpeed = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift) ? 9f : 6.2f;
        float speed = baseSpeed * SkinSpeed * (speedBoost > 0 ? 1.45f : 1f);
        Vector3 move = playerRoot.transform.TransformDirection(input) * speed;
        if (playerController.isGrounded)
        {
            if (verticalSpeed < 0) verticalSpeed = -1.5f;
            if (Input.GetKeyDown(KeyCode.Space) && !jumpLocked) { verticalSpeed = 8.2f; jumpLocked = true; }
        }
        else verticalSpeed -= 20f*dt;
        if (!Input.GetKey(KeyCode.Space)) jumpLocked = false;
        move.y = verticalSpeed;
        playerController.Move(move*dt);
        if (Input.GetKeyDown(KeyCode.C)) ToggleCombatStyle();
        if (Input.GetKeyDown(KeyCode.Alpha0)) { combatStyle = CombatStyle.Melee; }
        if (Input.GetKeyDown(KeyCode.Alpha1)) SwitchWeapon(0);
        if (Input.GetKeyDown(KeyCode.Alpha2)) SwitchWeapon(1);
        if (Input.GetKeyDown(KeyCode.Alpha3)) SwitchWeapon(2);
    }

    private void UpdateCombat(float dt)
    {
        fireCooldown = Mathf.Max(0,fireCooldown-dt);
        punchCooldown = Mathf.Max(0,punchCooldown-dt);
        kickCooldown = Mathf.Max(0,kickCooldown-dt);
        comboWindow = Mathf.Max(0,comboWindow-dt);
        if (comboWindow <= 0) comboCount = 0;
        if (reloadTimer > 0)
        {
            reloadTimer -= dt;
            if (reloadTimer <= 0) FinishReload();
        }
        if (Input.GetKeyDown(KeyCode.E)) { guarding = true; guardStartedAt = Time.time; }
        if (Input.GetKeyUp(KeyCode.E)) guarding = false;
        if (Input.GetMouseButtonDown(0)) { if (combatStyle == CombatStyle.Melee) Punch(); else Shoot(); }
        if (Input.GetMouseButtonDown(1)) Kick();
        if (Input.GetKeyDown(KeyCode.R) && combatStyle == CombatStyle.Guns) Reload();
        if (Input.GetKeyDown(KeyCode.G)) ThrowGrenade();
        if (Input.GetKeyDown(KeyCode.Q)) UseSuper();
        if (Input.GetKeyDown(KeyCode.F)) DropGrenadeSupply();
    }

    private void ToggleCombatStyle()
    {
        combatStyle = combatStyle == CombatStyle.Melee ? CombatStyle.Guns : CombatStyle.Melee;
        ShowToast(combatStyle == CombatStyle.Melee ? "格闘モード" : "銃器モード", 1.3f);
    }

    private void SwitchWeapon(int index)
    {
        if (index < 0 || index >= weapons.Length) return;
        currentWeapon = index; combatStyle = CombatStyle.Guns;
        ShowToast(weapons[index].Name, 1.2f);
    }

    private void Punch()
    {
        if (punchCooldown > 0) return;
        punchCooldown = .28f;
        comboCount = comboWindow > 0 ? comboCount+1 : 1;
        comboWindow = .65f;
        Vector3 origin = playerRoot.transform.position + Vector3.up*1.0f;
        Fighter target = FindMeleeTarget(2.5f, .48f);
        if (target != null)
        {
            float damage = (comboCount >= 3 ? 35 : 22) * SkinAttack * (damageBoost > 0 ? 1.6f : 1f);
            DamageBot(target, damage);
            superGauge = Mathf.Clamp(superGauge + 5f,0,100);
            ShowToast(comboCount >= 3 ? "コンボヒット！" : "パンチ命中！", .7f);
        }
        else ShowToast("パンチ！", .6f);
    }

    private void Kick()
    {
        if (kickCooldown > 0) return;
        kickCooldown = .68f;
        Fighter target = FindMeleeTarget(3.5f, .2f);
        if (target != null)
        {
            DamageBot(target, 42*SkinAttack*(damageBoost>0?1.6f:1f));
            target.Root.transform.position += playerRoot.transform.forward*1.1f;
            superGauge = Mathf.Clamp(superGauge+8,0,100);
            ShowToast("強力キック！", .9f);
        }
        else ShowToast("キック！", .6f);
    }

    private Fighter FindMeleeTarget(float range, float minimumDot)
    {
        Fighter best = null; float bestDist = range;
        Vector3 origin = playerRoot.transform.position + Vector3.up*1f;
        Vector3 forward = playerRoot.transform.forward;
        foreach (Fighter b in bots)
        {
            if (!b.Alive || b.IsDummy && selectedMode != GameMode.Practice && selectedMode != GameMode.Tutorial) continue;
            if (!CanDamage(b)) continue;
            Vector3 delta = b.Root.transform.position + Vector3.up*1f-origin;
            float d = delta.magnitude;
            if (d > range || d < .01f) continue;
            if (Vector3.Dot(forward,delta.normalized) < minimumDot) continue;
            if (d < bestDist) { best = b; bestDist = d; }
        }
        return best;
    }

    private void Shoot()
    {
        if (fireCooldown > 0 || reloadTimer > 0) return;
        WeaponData w = weapons[currentWeapon];
        bool unlimited = selectedMode == GameMode.Practice || selectedMode == GameMode.Tutorial;
        if (!unlimited && ammo[currentWeapon] <= 0) { Reload(); return; }
        if (!unlimited) ammo[currentWeapon]--;
        fireCooldown = w.Rate*(rapidBoost > 0 ? .55f : 1f);
        if (w.Rocket)
        {
            Vector3 dir = GetSpreadDirection(w.Spread);
            SpawnProjectile(playerCamera.transform.position+dir*.8f,dir*22f,3.2f,w.Damage*SkinAttack,true,false,false);
        }
        else
        {
            for (int i = 0; i < w.Pellets; i++)
            {
                Vector3 dir = GetSpreadDirection(w.Spread);
                RaycastHit hit;
                if (Physics.Raycast(playerCamera.transform.position,dir,out hit,w.Range))
                {
                    Fighter target = FindFighterFromCollider(hit.collider);
                    if (target != null && CanDamage(target))
                    {
                        float damage = w.Damage*(damageBoost>0?1.6f:1f)*SkinAttack;
                        DamageBot(target,damage);
                    }
                }
            }
        }
        superGauge = Mathf.Clamp(superGauge+2f,0,100);
    }

    private Vector3 GetSpreadDirection(float spread)
    {
        Vector3 direction = playerCamera.transform.forward;
        direction += playerCamera.transform.right*UnityEngine.Random.Range(-spread,spread);
        direction += playerCamera.transform.up*UnityEngine.Random.Range(-spread,spread);
        return direction.normalized;
    }

    private void Reload()
    {
        WeaponData w = weapons[currentWeapon];
        if (reloadTimer > 0 || ammo[currentWeapon] >= w.Magazine || reserve[currentWeapon] <= 0) return;
        reloadTimer = w.Reload; ShowToast("リロード中…", 1f);
    }

    private void FinishReload()
    {
        WeaponData w = weapons[currentWeapon];
        int need = w.Magazine-ammo[currentWeapon];
        int amount = Mathf.Min(need,reserve[currentWeapon]);
        ammo[currentWeapon] += amount; reserve[currentWeapon] -= amount;
        ShowToast("リロード完了", .8f);
    }

    private void ThrowGrenade()
    {
        if (grenades <= 0) { ShowToast("手榴弾がありません。緑の補給箱を探そう。", 2f); return; }
        grenades--;
        Vector3 dir = playerCamera.transform.forward;
        SpawnProjectile(playerCamera.transform.position+dir*.8f,dir*13f+Vector3.up*5f,1.2f,85*SkinAttack,false,true,false);
    }

    private void DropGrenadeSupply()
    {
        if (Time.time < nextGrenadeSupply) { ShowToast("補給箱は5秒ごとに設置できます。", 1.5f); return; }
        if (grenades < 3) { ShowToast("設置には手榴弾が3個必要です。", 1.5f); return; }
        grenades -= 3; nextGrenadeSupply = Time.time+5f;
        Vector3 p = playerRoot.transform.position + playerRoot.transform.forward*2.5f;
        SpawnPickup(ItemKind.GrenadeBox,p);
        ShowToast("手榴弾補給箱を設置！",1.5f);
    }

    private void UseSuper()
    {
        if (superGauge < 100) { ShowToast("必殺技にはゲージ100%が必要です。",1.4f); return; }
        superGauge = 0;
        Vector3 center = playerRoot.transform.position;
        foreach (Fighter b in bots.ToArray())
        {
            if (b.Alive && CanDamage(b) && Vector3.Distance(b.Root.transform.position,center) < 14f)
                DamageBot(b,(b.IsBoss?180:150)*SkinAttack);
        }
        CreatePulseEffect(center,CurrentStage.Accent);
        PlayerPrefs.SetInt("NS8_superUses",PlayerPrefs.GetInt("NS8_superUses",0)+1);
        ShowToast("スーパー衝撃波！",2f);
    }

    private void SpawnProjectile(Vector3 position, Vector3 velocity, float life, float damage, bool rocket, bool grenade, bool enemy)
    {
        Material mat = MakeMaterial(grenade ? new Color(.35f,1f,.5f) : rocket ? new Color(1f,.45f,.14f) : new Color(1f,.7f,.35f), grenade ? Color.green : new Color(1f,.25f,.04f), .25f, .8f);
        GameObject go = GameObject.CreatePrimitive(grenade ? PrimitiveType.Sphere : PrimitiveType.Sphere);
        go.name = grenade ? "Grenade" : rocket ? "Rocket" : enemy ? "EnemyShot" : "Projectile";
        go.transform.position = position; go.transform.localScale = Vector3.one*(grenade ? .32f : rocket ? .42f : .15f);
        go.GetComponent<Renderer>().sharedMaterial = mat;
        Collider c = go.GetComponent<Collider>(); if (c != null) Destroy(c);
        go.transform.SetParent(worldRoot.transform);
        projectiles.Add(new Projectile { Object=go, Velocity=velocity, Life=life, Damage=damage, Rocket=rocket, Grenade=grenade, Enemy=enemy });
    }

    private void UpdateProjectiles(float dt)
    {
        for (int i = projectiles.Count-1; i >= 0; i--)
        {
            Projectile p = projectiles[i];
            if (p.Object == null) { projectiles.RemoveAt(i); continue; }
            p.Life -= dt;
            if (p.Grenade) p.Velocity += Vector3.down*12f*dt;
            Vector3 old = p.Object.transform.position;
            Vector3 next = old+p.Velocity*dt;
            RaycastHit hit;
            bool collided = Physics.Linecast(old,next,out hit);
            p.Object.transform.position = next;
            if (p.Enemy && (Vector3.Distance(next,playerCamera.transform.position)<.75f || collided && hit.collider.GetComponentInParent<CharacterController>() != null))
            {
                HitPlayer(p.Damage,null); p.Life = 0;
            }
            else if (!p.Enemy && collided && !p.Grenade)
            {
                Fighter target = FindFighterFromCollider(hit.collider);
                if (target != null && CanDamage(target)) DamageBot(target,p.Damage);
                if (p.Rocket) Explode(next,p.Damage,9f);
                p.Life = 0;
            }
            if (p.Grenade && (next.y <= .2f || p.Life <= 0))
            {
                Explode(next,p.Damage,8f); p.Life = 0;
            }
            else if (p.Life <= 0 && p.Rocket) Explode(next,p.Damage,9f);
            if (p.Life <= 0)
            {
                Destroy(p.Object); projectiles.RemoveAt(i);
            }
        }
    }

    private void Explode(Vector3 center, float damage, float radius)
    {
        foreach (Fighter b in bots.ToArray())
        {
            if (!b.Alive || !CanDamage(b)) continue;
            float d = Vector3.Distance(center,b.Root.transform.position+Vector3.up);
            if (d < radius) DamageBot(b,damage*(1f-d/radius*.5f));
        }
        if (Vector3.Distance(center,playerRoot.transform.position) < radius && center.y > .5f) { /* own grenades do not self-damage in this conversion */ }
        CreatePulseEffect(center,new Color(1f,.42f,.12f));
    }

    private void UpdateBots(float dt)
    {
        foreach (Fighter b in bots.ToArray())
        {
            if (!b.Alive)
            {
                b.Respawn -= dt;
                if (b.Respawn <= 0 && selectedMode != GameMode.BossBattle)
                {
                    b.Alive = true; b.Hp = b.MaxHp; b.Root.SetActive(true); b.Root.transform.position = FindOpenPosition();
                    b.Destination = FindOpenPosition();
                }
                continue;
            }
            if (b.IsDummy) { b.Root.transform.Rotate(0,15f*dt,0); continue; }
            Vector3 playerPos = playerRoot.transform.position;
            Vector3 enemyPos = b.Root.transform.position;
            Vector3 toPlayer = playerPos-enemyPos;
            float distance = toPlayer.magnitude;
            float difficulty = (cpuLevel-1)/10f;
            b.ThinkTimer -= dt;
            if (b.ThinkTimer <= 0 || Vector3.Distance(enemyPos,b.Destination)<2f)
            {
                b.ThinkTimer = UnityEngine.Random.Range(1.1f,2.8f);
                Vector2 offset = UnityEngine.Random.insideUnitCircle.normalized*UnityEngine.Random.Range(distance>14?5f:3.5f,distance>14?13f:9f);
                b.Destination = new Vector3(playerPos.x+offset.x,0,playerPos.z+offset.y);
                b.Destination.x = Mathf.Clamp(b.Destination.x,-42,42); b.Destination.z = Mathf.Clamp(b.Destination.z,-42,42);
                if (UnityEngine.Random.value < .22f) b.Strafe *= -1;
            }
            Vector3 toDest = b.Destination-enemyPos; toDest.y=0;
            if (toDest.sqrMagnitude > 1f)
            {
                Vector3 direction = toDest.normalized;
                Vector3 side = Vector3.Cross(Vector3.up,direction)*b.Strafe*.24f;
                float moveSpeed = (b.IsBoss?2.1f:3.2f+difficulty*2.5f);
                Vector3 candidate = enemyPos+(direction+side).normalized*moveSpeed*dt;
                candidate.x = Mathf.Clamp(candidate.x,-43,43); candidate.z = Mathf.Clamp(candidate.z,-43,43);
                if (!InsideObstacle(candidate,.65f)) b.Root.transform.position = candidate;
                else b.Destination = FindOpenPosition();
            }
            if (distance > .1f) b.Root.transform.rotation = Quaternion.LookRotation(new Vector3(toPlayer.x,0,toPlayer.z));
            b.AttackTimer -= dt;
            float attackRange = b.IsBoss ? 34f : 29f;
            if (b.AttackTimer <= 0 && distance < attackRange && selectedMode != GameMode.Practice && selectedMode != GameMode.Tutorial)
            {
                b.AttackTimer = UnityEngine.Random.Range(1.5f,2.5f)-difficulty*.65f;
                Vector3 dir = (playerPos+Vector3.up*1f-(enemyPos+Vector3.up*1.3f)).normalized;
                float chance = .28f+difficulty*.62f;
                if (Vector3.Dot(b.Root.transform.forward,dir) > .18f && UnityEngine.Random.value < chance)
                    SpawnProjectile(enemyPos+Vector3.up*1.35f,dir*(b.IsBoss?19f:17f),3f,(b.IsBoss?18f:7f+cpuLevel*1.15f),false,false,true);
                if (distance < 2.2f && UnityEngine.Random.value < .35f) HitPlayer(b.IsBoss?22:8+cpuLevel,b);
            }
        }
    }

    private bool InsideObstacle(Vector3 position, float radius)
    {
        for (int i=0;i<solidObstacles.Count;i++)
        {
            Bounds b=solidObstacles[i]; b.Expand(new Vector3(radius*2,0,radius*2));
            if (b.Contains(new Vector3(position.x,b.center.y,position.z))) return true;
        }
        return false;
    }

    private bool CanDamage(Fighter fighter)
    {
        if (fighter == null || fighter.IsPlayer) return false;
        if (teamRule >= 2 && fighter.Team == playerTeam) return false;
        return true;
    }

    private void DamageBot(Fighter bot, float amount)
    {
        if (bot == null || !bot.Alive || !CanDamage(bot)) return;
        bot.Hp -= Mathf.Max(1,Mathf.RoundToInt(amount));
        superGauge = Mathf.Clamp(superGauge+amount*.045f,0,100);
        cameraShake = Mathf.Max(cameraShake,.06f);
        if (bot.Hp <= 0)
        {
            bot.Hp = 0; bot.Alive = false; bot.Root.SetActive(false);
            bot.Respawn = selectedMode == GameMode.Practice || selectedMode == GameMode.Tutorial ? 1.2f : bot.IsBoss ? 9999f : 4.5f;
            int reward = bot.IsDummy ? 0 : bot.IsBoss ? 250 : 100;
            score += reward; if (!bot.IsDummy) { kills++; totalKills++; stageKills++; PlayerPrefs.SetInt("NS8_totalKills",totalKills); PlayerPrefs.SetInt("NS8_stageKills",stageKills); }
            if (bot.IsBoss) { bossClears++; PlayerPrefs.SetInt("NS8_bossClears",bossClears); superGauge=100; }
            if (!bot.IsDummy && selectedMode != GameMode.Practice && selectedMode != GameMode.Tutorial && UnityEngine.Random.value < .38f) SpawnPickup(ItemKind.GrenadeBox,bot.Root.transform.position);
            ShowToast(bot.Name+" 撃破！ +"+reward+"点",2f);
            if (bot.IsBoss && selectedMode == GameMode.BossBattle) EndMatch(true);
        }
    }

    private void HitPlayer(float amount, Fighter attacker)
    {
        if (selectedMode == GameMode.Practice || selectedMode == GameMode.Tutorial || respawnTimer > 0) return;
        if (teamRule >= 2 && attacker != null && attacker.Team == playerTeam) return;
        float damage = amount/SkinDefense;
        if (guarding)
        {
            bool perfect = Time.time-guardStartedAt <= .25f;
            if (perfect)
            {
                superGauge = Mathf.Clamp(superGauge+38,0,100);
                if (attacker != null && attacker.Alive)
                {
                    attacker.Root.transform.position -= attacker.Root.transform.forward*3f;
                    attacker.AttackTimer = 1.4f;
                }
                ShowToast("JUST PARRY! ダメージ無効・衝撃波",1.5f);
                CreatePulseEffect(playerRoot.transform.position, new Color(.25f,.85f,1f));
                return;
            }
            damage *= .25f;
        }
        int absorbed = Mathf.Min(shield,Mathf.CeilToInt(damage));
        shield -= absorbed; hp -= Mathf.CeilToInt(damage)-absorbed;
        cameraShake = .25f;
        if (hp <= 0)
        {
            hp = 0; score = Mathf.Max(0,score-25); respawnTimer = 3f;
            ShowToast((attacker != null ? attacker.Name : "敵CPU")+" に撃破された！ 3秒後に復活",2f);
            if (attacker != null) { attacker.Score += 100; attacker.Kills++; }
        }
    }

    private void UpdateRespawn(float dt)
    {
        if (respawnTimer <= 0) return;
        respawnTimer -= dt;
        if (respawnTimer <= 0)
        {
            hp=100; shield=0; playerRoot.transform.position=FindOpenPosition(); verticalSpeed=0;
            superGauge=Mathf.Clamp(superGauge+10,0,100); ShowToast("復活！",1.2f);
        }
    }

    private void SpawnPickup(ItemKind kind, Vector3 position)
    {
        if (pickups.Count >= 10) return;
        Color c = kind == ItemKind.Health ? new Color(.2f,1f,.5f) : kind == ItemKind.Shield ? new Color(.2f,.65f,1f) : kind == ItemKind.Speed ? new Color(1f,.85f,.2f) : kind == ItemKind.Rapid ? new Color(1f,.3f,.8f) : kind == ItemKind.Damage ? new Color(1f,.42f,.18f) : kind == ItemKind.Rocket ? new Color(.65f,.4f,1f) : kind == ItemKind.Super ? new Color(.3f,.95f,1f) : new Color(.15f,1f,.38f);
        GameObject obj;
        if (kind == ItemKind.GrenadeBox) obj = MakePrimitive(PrimitiveType.Cube,"GrenadeSupply",position+Vector3.up*.45f,new Vector3(1.05f,.9f,.9f),MakeMaterial(new Color(.04f,.42f,.18f),c*.7f));
        else obj = MakePrimitive(PrimitiveType.Sphere,"Pickup_"+kind,position+Vector3.up*1.1f,Vector3.one*.8f,MakeMaterial(c,c,.5f,.8f),null,false);
        obj.transform.SetParent(worldRoot.transform,true);
        float ringLocalY = kind == ItemKind.GrenadeBox ? -.37f : -1.02f;
        GameObject ring = MakePrimitive(PrimitiveType.Cylinder,"PickupRing",new Vector3(0,ringLocalY,0),new Vector3(kind==ItemKind.GrenadeBox?1.5f:1.2f,.04f,kind==ItemKind.GrenadeBox?1.5f:1.2f),MakeMaterial(c,c),obj.transform,false);
        pickups.Add(new Pickup { Object=obj, Kind=kind, Phase=UnityEngine.Random.Range(0f,6.28f) });
    }

    private void UpdatePickups(float dt)
    {
        itemSpawnTimer -= dt;
        if (itemSpawnTimer <= 0)
        {
            itemSpawnTimer = UnityEngine.Random.Range(8f,14f);
            if (pickups.Count < 7 && selectedMode != GameMode.Tutorial && selectedMode != GameMode.Practice)
            {
                ItemKind[] pool = { ItemKind.Health,ItemKind.Shield,ItemKind.Speed,ItemKind.Rapid,ItemKind.Damage,ItemKind.Rocket,ItemKind.Super,ItemKind.GrenadeBox };
                SpawnPickup(pool[UnityEngine.Random.Range(0,pool.Length)],FindOpenPosition());
            }
        }
        for (int i=pickups.Count-1;i>=0;i--)
        {
            Pickup p=pickups[i]; if(p.Object==null){pickups.RemoveAt(i);continue;}
            p.Phase += dt*1.4f; p.Object.transform.Rotate(0,75f*dt,0);
            Vector3 pos=p.Object.transform.position;
            if(p.Kind!=ItemKind.GrenadeBox) { pos.y=1.1f+Mathf.Sin(p.Phase)*.18f; p.Object.transform.position=pos; }
            if(Vector3.Distance(playerRoot.transform.position,p.Object.transform.position)<(p.Kind==ItemKind.GrenadeBox?2f:1.6f))
            {
                ApplyPickup(p.Kind); Destroy(p.Object); pickups.RemoveAt(i);
            }
        }
    }

    private void ApplyPickup(ItemKind kind)
    {
        switch(kind)
        {
            case ItemKind.Health: hp=Mathf.Min(100,hp+35); ShowToast("回復キット +35",1f); break;
            case ItemKind.Shield: shield=Mathf.Min(100,shield+50); ShowToast("シールド +50",1f); break;
            case ItemKind.Speed: speedBoost=12; ShowToast("移動速度アップ 12秒",1f); break;
            case ItemKind.Rapid: rapidBoost=10; ShowToast("連射速度アップ 10秒",1f); break;
            case ItemKind.Damage: damageBoost=10; ShowToast("攻撃力アップ 10秒",1f); break;
            case ItemKind.Rocket: reserve[2]+=6; ShowToast("ロケット弾 +6",1f); break;
            case ItemKind.Super: superGauge=100; ShowToast("必殺技ゲージ最大！",1f); break;
            case ItemKind.GrenadeBox: grenades=Mathf.Min(9,grenades+3); ShowToast("手榴弾 +3",1f); break;
        }
        score+=5; superGauge=Mathf.Clamp(superGauge+20,0,100);
    }

    private void UpdateEvents(float dt)
    {
        if(coreObject!=null){coreObject.transform.Rotate(0,35f*dt,18f*dt);Vector3 p=coreObject.transform.position;p.y=5f+Mathf.Sin(Time.time*2f)*.5f;coreObject.transform.position=p;}
        eventTimer-=dt;
        if(eventTimer<=0)
        {
            eventTimer=UnityEngine.Random.Range(47f,65f);
            CreatePulseEffect(Vector3.zero,CurrentStage.Accent);
            foreach(Fighter b in bots) if(b.Alive && b.Root.transform.position.magnitude<12) DamageBot(b,b.IsBoss?35:25);
            if(playerRoot.transform.position.magnitude<12){superGauge=Mathf.Clamp(superGauge+25,0,100);shield=Mathf.Clamp(shield+15,0,100);ShowToast("コア地帯：必殺技 +25 ／ シールド +15",2f);}
            else ShowToast("エネルギー急上昇！ 中央コアへ",2f);
        }
        speedBoost=Mathf.Max(0,speedBoost-dt);rapidBoost=Mathf.Max(0,rapidBoost-dt);damageBoost=Mathf.Max(0,damageBoost-dt);
        float remaining=matchMinutes<=0?99999f:matchMinutes*60f-matchElapsed;
        if(matchMinutes>0 && remaining<=30f && !isOverdrive){isOverdrive=true;ShowToast("OVERDRIVE TIME！ 攻撃力 ×1.3",3f);}
    }

    private void UpdateMatchClock(float dt)
    {
        matchElapsed+=dt;
        if(matchMinutes>0 && matchElapsed>=matchMinutes*60f){EndMatch(false);return;}
        if(scoreLimit>0 && score>=scoreLimit){EndMatch(false);return;}
        if(scoreLimit>0)
        {
            foreach(Fighter b in bots) if(b.Score>=scoreLimit){EndMatch(false);return;}
        }
    }

    private void EndMatch(bool bossWin)
    {
        if(state!=RunState.Playing)return;
        state=RunState.Result; Cursor.lockState=CursorLockMode.None;Cursor.visible=true;
        bool won=bossWin || (selectedMode==GameMode.CpuBattle && score>=bots.Where(b=>!b.IsDummy).Select(b=>b.Score).DefaultIfEmpty(0).Max());
        if(won){totalWins++;stageWins++;PlayerPrefs.SetInt("NS8_totalWins",totalWins);PlayerPrefs.SetInt("NS8_stageWins",stageWins);}
        PlayerPrefs.Save();
        resultTitle=bossWin?"BOSS CLEAR!":won?"VICTORY!":"MATCH FINISHED";
        resultText="最終得点："+score.ToString("N0")+"点\n撃破数："+kills+"\n経過時間："+TimeSpan.FromSeconds(matchElapsed).ToString(@"mm\:ss")+"\nステージ："+CurrentStage.Name;
        if(selectedMode==GameMode.BossBattle && !bossWin) resultText+="\nボスを撃破できませんでした。";
    }

    private void PauseGame()
    {
        state=RunState.Paused; Cursor.lockState=CursorLockMode.None;Cursor.visible=true;
    }

    private void ResumeGame()
    {
        state=RunState.Playing; Cursor.lockState=CursorLockMode.Locked;Cursor.visible=false;
    }

    private void ReturnToMenu()
    {
        CleanupWorld();state=RunState.Menu;showCommands=false;
    }

    private void CreatePulseEffect(Vector3 position, Color color)
    {
        GameObject pulse = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        pulse.name="NeonPulse";pulse.transform.position=position+Vector3.up*.15f;pulse.transform.localScale=Vector3.one*.5f;
        Renderer r=pulse.GetComponent<Renderer>();r.sharedMaterial=MakeMaterial(color,color,.2f,.9f);
        Collider c=pulse.GetComponent<Collider>();if(c!=null)Destroy(c);
        pulse.transform.SetParent(worldRoot.transform,true);
        StartCoroutine(PulseRoutine(pulse));
    }

    private System.Collections.IEnumerator PulseRoutine(GameObject pulse)
    {
        float t=0;
        while(t<.5f && pulse!=null){t+=Time.deltaTime;float k=t/.5f;pulse.transform.localScale=Vector3.one*(.5f+k*20f);yield return null;}
        if(pulse!=null)Destroy(pulse);
    }

    private void UpdateToast(float dt)
    {
        if(toastTimer>0)toastTimer-=dt;
    }

    private void ShowToast(string text,float duration)
    {
        toastText=text;toastTimer=duration;
    }

    private void UpdateToast(string text,float duration) { ShowToast(text,duration); }

    private void DrawHud()
    {
        if(state==RunState.Menu)return;
        GUIStyle box=new GUIStyle(GUI.skin.box){alignment=TextAnchor.MiddleLeft,fontSize=13,richText=true};
        GUIStyle big=new GUIStyle(GUI.skin.label){fontSize=20,fontStyle=FontStyle.Bold};big.normal.textColor=Color.white;
        GUILayout.BeginArea(new Rect(12,10,Screen.width-24,85));
        GUILayout.BeginHorizontal();
        GUILayout.BeginVertical(GUI.skin.box,GUILayout.Width(125));GUILayout.Label("体力  "+hp+" / 100");DrawBar(hp/100f,new Color(.2f,1f,.55f));GUILayout.EndVertical();
        GUILayout.BeginVertical(GUI.skin.box,GUILayout.Width(125));GUILayout.Label("シールド  "+shield+" / 100");DrawBar(shield/100f,new Color(.25f,.65f,1f));GUILayout.EndVertical();
        GUILayout.BeginVertical(GUI.skin.box,GUILayout.Width(130));GUILayout.Label("得点 ／ 撃破");GUILayout.Label(score+" ／ "+kills,big);GUILayout.EndVertical();
        GUILayout.BeginVertical(GUI.skin.box,GUILayout.Width(125));GUILayout.Label("参加人数");GUILayout.Label((bots.Count+1)+" / 8",big);GUILayout.EndVertical();
        GUILayout.BeginVertical(GUI.skin.box,GUILayout.Width(130));GUILayout.Label("残り時間");string time=matchMinutes==0?"∞":TimeSpan.FromSeconds(Math.Max(0,matchMinutes*60-matchElapsed)).ToString(@"mm\:ss");GUILayout.Label(time,big);GUILayout.EndVertical();
        GUILayout.FlexibleSpace();
        GUILayout.BeginVertical(GUI.skin.box,GUILayout.Width(145));GUILayout.Label("Q 必殺技  "+Mathf.FloorToInt(superGauge)+"%");DrawBar(superGauge/100f,new Color(.7f,.4f,1f));GUILayout.Label("G 手榴弾："+grenades);GUILayout.EndVertical();
        GUILayout.EndHorizontal();GUILayout.EndArea();
        GUILayout.BeginArea(new Rect(12,Screen.height-70,450,60));
        GUILayout.BeginHorizontal(GUI.skin.box);GUILayout.Label(combatStyle==CombatStyle.Melee?"格闘モード・素手":"銃器モード・"+weapons[currentWeapon].Name);
        if(combatStyle==CombatStyle.Guns)GUILayout.Label((selectedMode==GameMode.Practice||selectedMode==GameMode.Tutorial?"∞":ammo[currentWeapon]+" / "+reserve[currentWeapon]));
        GUILayout.Label("シフト：ダッシュ ／ E："+(guarding?"ガード中":"ガード"));GUILayout.EndHorizontal();GUILayout.EndArea();
        DrawLeaderboard();
        DrawCrosshair();
        if(toastTimer>0){GUIStyle toast=new GUIStyle(GUI.skin.box){alignment=TextAnchor.MiddleCenter,fontSize=15,fontStyle=FontStyle.Bold};toast.normal.textColor=new Color(.7f,.96f,1f);GUI.Box(new Rect(Screen.width*.2f,Screen.height*.17f,Screen.width*.6f,42),toastText,toast);}
        if(isOverdrive){GUIStyle ov=new GUIStyle(GUI.skin.label){alignment=TextAnchor.MiddleCenter,fontSize=17,fontStyle=FontStyle.Bold};ov.normal.textColor=new Color(1f,.5f,.25f);GUI.Label(new Rect(Screen.width*.35f,Screen.height*.23f,Screen.width*.3f,30),"⚠ OVERDRIVE ×1.3",ov);}
        if(selectedMode==GameMode.BossBattle){Fighter boss=bots.FirstOrDefault(b=>b.IsBoss);if(boss!=null){GUILayout.BeginArea(new Rect(Screen.width*.35f,95,Screen.width*.3f,42),GUI.skin.box);GUILayout.Label("BOSS HP  "+Mathf.Max(0,boss.Hp)+" / "+boss.MaxHp);DrawBar((float)boss.Hp/boss.MaxHp,new Color(1f,.18f,.4f));GUILayout.EndArea();}}
    }

    private void DrawBar(float value,Color color)
    {
        Rect r=GUILayoutUtility.GetRect(100,8,GUILayout.ExpandWidth(true));
        GUI.color=new Color(.08f,.16f,.23f);GUI.DrawTexture(r,Texture2D.whiteTexture);GUI.color=color;GUI.DrawTexture(new Rect(r.x,r.y,r.width*Mathf.Clamp01(value),r.height),Texture2D.whiteTexture);GUI.color=Color.white;
    }

    private void DrawLeaderboard()
    {
        List<Fighter> ranked=bots.Where(b=>!b.IsDummy).OrderByDescending(b=>b.Score).Take(6).ToList();
        GUILayout.BeginArea(new Rect(Screen.width-210,105,198,Math.Min(270,Screen.height*.4f)),GUI.skin.box);
        GUILayout.Label("順位表",HeaderStyle());
        GUILayout.Label("1. "+playerName+"  " + score + "点");
        int index=2;foreach(Fighter f in ranked){GUILayout.Label(index+". "+f.Name+"  "+f.Score+"点");index++;}
        GUILayout.EndArea();
    }

    private void DrawCrosshair()
    {
        float cx=Screen.width*.5f,cy=Screen.height*.5f;
        GUI.color=new Color(.78f,1f,1f,.9f);
        GUI.DrawTexture(new Rect(cx-1,cy-11,2,22),Texture2D.whiteTexture);
        GUI.DrawTexture(new Rect(cx-11,cy-1,22,2),Texture2D.whiteTexture);
        GUI.color=Color.white;
    }

    private void DrawPause()
    {
        GUILayout.BeginArea(new Rect(Screen.width*.3f,Screen.height*.27f,Screen.width*.4f,Screen.height*.45f),GUI.skin.window);
        CenterLabel("PAUSED",30,new Color(.5f,.9f,1f));
        if(GUILayout.Button("戦闘に戻る",GUILayout.Height(42)))ResumeGame();
        if(GUILayout.Button("タイトルへ戻る",GUILayout.Height(42)))ReturnToMenu();
        GUILayout.EndArea();
    }

    private void DrawResult()
    {
        GUILayout.BeginArea(new Rect(Screen.width*.25f,Screen.height*.22f,Screen.width*.5f,Screen.height*.58f),GUI.skin.window);
        CenterLabel(resultTitle,34,new Color(1f,.83f,.4f));
        CenterLabel(resultText,15,Color.white);
        GUILayout.Space(15);
        if(GUILayout.Button("もう一度プレイ",GUILayout.Height(42)))StartMatch();
        if(GUILayout.Button("タイトルへ戻る",GUILayout.Height(42)))ReturnToMenu();
        GUILayout.EndArea();
    }

    private void DrawCommands()
    {
        Rect r=new Rect(Screen.width*.22f,Screen.height*.12f,Screen.width*.56f,Screen.height*.76f);
        GUILayout.BeginArea(r,GUI.skin.window);
        GUILayout.BeginHorizontal();CenterLabel("NEON STRIKE 8P ／ COMMAND",22,new Color(.4f,.92f,1f));GUILayout.FlexibleSpace();if(GUILayout.Button("閉じる",GUILayout.Width(70)))showCommands=false;GUILayout.EndHorizontal();
        commandScroll=GUILayout.BeginScrollView(commandScroll);
        string[] lines={"W / A / S / D：前後左右に移動","マウス：視点・照準操作（ゲーム画面でマウス固定）","左クリック：パンチ（格闘）／射撃（銃器）","右クリック：キック","E：ガード。攻撃直前0.25秒以内ならジャストガード","C：格闘モード／銃器モード切り替え","0：素手に戻る ／ 1・2・3：武器選択","SPACE：ジャンプ ／ SHIFT：ダッシュ","R：リロード ／ G：手榴弾 ／ F：補給箱を設置（手榴弾3個）","Q：必殺技（ゲージ100%） ／ Z：コマンド表","ESC：一時停止","アイテム：回復・盾・速度・連射・攻撃力・ロケット・必殺技・手榴弾補給","残り30秒：OVERDRIVE（攻撃力1.3倍）"};
        foreach(string line in lines)GUILayout.Label("◆ "+line,WrapStyle());
        GUILayout.EndScrollView();GUILayout.EndArea();
    }
}
