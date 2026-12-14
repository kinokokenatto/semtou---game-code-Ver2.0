// ============================================================================
// NEON STRIKE 8P — C++ Edition
// Browser/Three.js implementation re-created as a native C++17 + raylib game.
// Original HTML features retained in the native version:
// CPU / tutorial / practice / boss / online modes, FPS mouse aim, 3 weapons,
// melee, guard & parry, dash/jump, grenades, super attack, items, teams,
// stages/unlocks, skins/profile, score/time limits and 8-player UDP networking.
//
// Build: see README_NEON_STRIKE_CPP.txt and CMakeLists.txt.
// ============================================================================

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <vector>
#include <random>
#include <chrono>
#include <thread>
#include <limits>

#ifdef _WIN32
    #define WIN32_LEAN_AND_MEAN
    #include <winsock2.h>
    #include <ws2tcpip.h>
    #pragma comment(lib, "ws2_32.lib")
    using NativeSocket = SOCKET;
    static constexpr NativeSocket BAD_SOCKET = INVALID_SOCKET;
#else
    #include <sys/types.h>
    #include <sys/socket.h>
    #include <arpa/inet.h>
    #include <fcntl.h>
    #include <unistd.h>
    using NativeSocket = int;
    static constexpr NativeSocket BAD_SOCKET = -1;
#endif

#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"

namespace neon {

static constexpr int SCREEN_W = 1440;
static constexpr int SCREEN_H = 900;
static constexpr int MAX_PLAYERS = 8;
static constexpr float ARENA_LIMIT = 45.5f;
static constexpr unsigned short NET_PORT = 28470;
static constexpr std::uint32_t NET_MAGIC = 0x4E535438; // NST8
static constexpr float PI_F = 3.14159265358979323846f;

static std::mt19937 rng{std::random_device{}()};
static float randf(float lo, float hi) { std::uniform_real_distribution<float> d(lo, hi); return d(rng); }
static int randi(int lo, int hi) { std::uniform_int_distribution<int> d(lo, hi); return d(rng); }
static float clampf(float v, float lo, float hi) { return std::max(lo, std::min(hi, v)); }
static Vector3 v3(float x, float y, float z) { return Vector3{x,y,z}; }
static Vector3 flat(Vector3 v) { return Vector3{v.x, 0.0f, v.z}; }
static float len2(Vector3 v) { return std::sqrt(v.x*v.x + v.z*v.z); }
static Vector3 norm2(Vector3 v) { float l=len2(v); return l>0.0001f ? Vector3{v.x/l,0,v.z/l} : Vector3{0,0,0}; }
static Color withAlpha(Color c, unsigned char a) { c.a=a; return c; }

struct Weapon {
    const char* name;
    int mag, reserve;
    float damage, rate, reload, spread, range;
    int pellets;
    bool rocket;
};
static const std::array<Weapon,3> WEAPONS{{
    {"ASSAULT RIFLE", 40,160,22.0f,.12f,1.25f,.012f,85.0f,1,false},
    {"PULSE SHOTGUN", 8,48,13.0f,.72f,1.55f,.075f,34.0f,8,false},
    {"ROCKET LAUNCHER",4,20,95.0f,1.05f,1.80f,.006f,70.0f,1,true}
}};

struct Stage {
    const char* name;
    Color floor, wall, accent, sky;
    int unlockWins, unlockKills, unlockBoss;
};
static const std::array<Stage,4> STAGES{{
    {"NEON CITY", Color{35,58,76,255}, Color{23,47,73,255}, Color{45,220,255,255}, Color{8,24,39,255}, 0,0,0},
    {"SKY SANCTUARY", Color{80,115,145,255}, Color{39,87,125,255}, Color{120,225,255,255}, Color{18,46,84,255}, 3,0,0},
    {"MAGMA CORE", Color{102,63,58,255}, Color{97,39,45,255}, Color{255,95,48,255}, Color{50,16,24,255}, 0,20,0},
    {"VOID TEMPLE", Color{75,67,105,255}, Color{48,35,79,255}, Color{190,115,255,255}, Color{16,11,42,255}, 5,30,1}
}};

struct Skin {
    const char* name;
    Color color;
    float attack, defense, speed, superGain;
    int unlockKills, unlockWins, unlockSuper;
};
static const std::array<Skin,5> SKINS{{
    {"NEON CYAN", Color{0,243,255,255},1.00f,1.00f,1.00f,1.00f,0,0,0},
    {"CRIMSON", Color{255,30,86,255},1.15f,.95f,1.00f,1.00f,5,0,0},
    {"EMERALD", Color{0,255,136,255},.95f,.95f,1.15f,1.00f,0,2,0},
    {"IMPERIAL GOLD", Color{255,215,0,255},1.05f,1.20f,.90f,1.00f,0,5,0},
    {"VOID PURPLE", Color{184,41,255,255},1.05f,1.00f,1.05f,1.20f,0,0,15}
}};

struct Profile {
    int wins=0, kills=0, bossKills=0, superUses=0, matches=0;
    int selectedSkin=0, bestScore=0;
};

struct Player {
    int id=-1;
    std::string name="CPU";
    Vector3 pos{0,0,0}, vel{0,0,0};
    float yaw=0, pitch=0, hp=100, shield=0;
    float respawn=0, shotCd=0, meleeCd=0, strafeSign=1, aiThink=0, parryTimer=0;
    int score=0, kills=0, team=-1;
    int colorIndex=0;
    bool alive=true, bot=false, boss=false, dummy=false, remote=false;
    bool guarding=false;
};

struct Obstacle { Vector3 pos, size; Color color; bool solid=true; };
enum class ItemKind : int { Health, Shield, Speed, Rapid, Damage, Grenade, Super };
struct Item { Vector3 pos; ItemKind kind; float life=22; float spin=0; };
struct Projectile { Vector3 pos, vel; float damage=60, life=4, radius=.22f; int owner=-1; bool rocket=false, grenade=false; };
struct Particle { Vector3 pos, vel; Color color; float life=.35f, maxLife=.35f, size=.12f; };

// Compact fixed-size UDP messages. A snapshot remains below a normal Ethernet MTU.
#pragma pack(push,1)
struct WirePlayer {
    std::uint32_t id;
    float x,z,yaw,pitch,hp;
    std::int32_t score,kills,team;
    char name[16];
    std::uint8_t flags;
};
struct NetPacket {
    std::uint32_t magic;
    std::uint8_t type, count;
    std::uint16_t reserved;
    std::uint32_t id;
    float x,z,yaw,pitch;
    std::int32_t value;
    char name[16];
    WirePlayer players[MAX_PLAYERS];
};
#pragma pack(pop)
enum : std::uint8_t { PK_HELLO=1, PK_WELCOME=2, PK_INPUT=3, PK_SNAPSHOT=4, PK_ATTACK=5, PK_BYE=6 };

class Game {
public:
    Game() { loadProfile(); skinIndex=profile.selectedSkin; if(!skinUnlocked(skinIndex)) skinIndex=0; }
    ~Game() { stopNetwork(); }
    bool init();
    void run();

private:
    enum class Mode { CPU, Tutorial, Practice, Boss, Online };
    enum class State { Title, JoinIP, Playing, Paused, Result };
    enum class Rule { FFA, Duel, Teams2, Teams4 };

    State state=State::Title;
    Mode mode=Mode::CPU;
    Rule rule=Rule::FFA;
    Profile profile;
    Font font{};
    bool customFont=false;
    bool soundOn=true, firstMouse=true, cursorCaptured=false, host=false, networkActive=false;
    bool matchWon=false, matchEnded=false, overdrive=false, guardWasDown=false;
    std::string playerName="PLAYER", joinIP="127.0.0.1", status="READY";
    std::string resultTitle, toast;
    float toastTime=0;
    int menuIndex=0, cpuCount=5, cpuLevel=5, stageIndex=0, skinIndex=0;
    int matchSeconds=300, scoreLimit=1000;
    int ammo[3]{40,8,4}, reserve[3]{160,48,20}, weaponIndex=0;
    int grenades=2, superCharge=0, tutorialStep=0, tutorialHits=0;
    int killsThisMatch=0, scoreThisMatch=0, bossKillsThisMatch=0;
    float pitch=0, yaw=0, elapsed=0, matchElapsed=0, fireCd=0, reloadTimer=0;
    float itemTimer=9, eventTimer=36, grenadeBoxTimer=25, dashCd=0, dashTime=0, jumpVelocity=0;
    float meleePunchCd=0, meleeKickCd=0, parryWindow=0, overdriveTimer=0;
    float boostSpeed=0, boostRapid=0, boostDamage=0;
    float hitFlash=0, damageFlash=0, shake=0, hitStop=.0f;
    float lastNetworkSend=0, lastSnapshot=0, lastHello=0;
    int localId=0;
    int stageUnlockMask=1;
    int matchRuleIndex=0;
    Player local;
    std::vector<Player> bots, remotePlayers;
    std::vector<Obstacle> obstacles;
    std::vector<Item> items;
    std::vector<Projectile> projectiles;
    std::vector<Particle> particles;
    Camera3D camera{};
    NativeSocket sock=BAD_SOCKET;
#ifdef _WIN32
    bool winsockStarted=false;
#endif
    struct Peer { sockaddr_in addr{}; Player p; float lastSeen=0, lastAttack=0; };
    std::map<std::uint32_t,Peer> peers;
    std::uint32_t nextPeerId=1;
    sockaddr_in serverAddr{};
    bool gotWelcome=false;
    std::array<int,4> teamScores{};
    std::vector<std::string> killFeed;

    void loadProfile();
    void saveProfile();
    void loadUIFont();
    void drawText(const std::string& s, float x, float y, float size, Color c, bool center=false);
    void setToast(const std::string& s, float seconds=2.0f);
    void sound(float freq=440, float duration=.07f, float volume=.045f);
    bool isTeamMode() const { return mode==Mode::CPU && (rule==Rule::Teams2 || rule==Rule::Teams4); }
    int teamCount() const { return rule==Rule::Teams4 ? 4 : 2; }
    Color accent() const { return STAGES[stageIndex].accent; }
    Color teamColor(int t) const;
    void drawTitle();
    void updateTitle();
    void beginMatch();
    void endMatch(bool won);
    void resetPlayer(Player& p, bool initial);
    Vector3 findOpenPosition();
    void spawnBots();
    void makeArena();
    void update(float dt);
    void updateMovement(float dt);
    void updateBots(float dt);
    void updateProjectiles(float dt);
    void updateItems(float dt);
    void updateMatch(float dt);
    void updateNetwork(float dt);
    void handleInput(float dt);
    void fireWeapon();
    void melee(bool kick);
    void throwGrenade();
    void useSuper();
    void reload();
    void damage(Player& target, float amount, Player* attacker);
    void explode(Vector3 at, float damageAmount, float radius, int owner);
    void addParticles(Vector3 at, Color color, int count, float power=5);
    void spawnItem();
    void applyItem(Player& p, ItemKind kind);
    void doRespawn(Player& p);
    Player* findHitTarget(Vector3 origin, Vector3 dir, float range, int shooterId);
    bool isEnemy(const Player& a, const Player& b) const;
    void addKill(const std::string& killer, const std::string& victim);
    void render();
    void drawWorld();
    void drawAvatar(const Player& p);
    void drawHUD();
    void drawOverlay();
    void drawLeaderboard();
    void drawStageAndItems();
    void captureMouse(bool on);
    Vector3 lookDirection() const;
    void resolveCollisions(Vector3& pos);
    void unlockProgress();
    bool skinUnlocked(int index) const;
    bool stageUnlocked(int index) const;
    void cycleSkin(int dir);
    void cycleStage(int dir);
    void startHost();
    void startJoin();
    void stopNetwork();
    void sendPacket(const NetPacket& packet, const sockaddr_in* to=nullptr);
    void sendSnapshot(const sockaddr_in& to);
    void handlePacket(const NetPacket& p, const sockaddr_in& from);
    void processRemoteAttack(const NetPacket& p);
    bool sameAddress(const sockaddr_in& a, const sockaddr_in& b) const;
    void receivePackets();
};

static void initSocketRuntime(bool& started) {
#ifdef _WIN32
    WSADATA wsa{};
    if (WSAStartup(MAKEWORD(2,2), &wsa)==0) started=true;
#else
    (void)started;
#endif
}
static void closeSocket(NativeSocket s) {
    if (s==BAD_SOCKET) return;
#ifdef _WIN32
    closesocket(s);
#else
    close(s);
#endif
}
static void makeNonBlocking(NativeSocket s) {
#ifdef _WIN32
    u_long mode=1; ioctlsocket(s,FIONBIO,&mode);
#else
    int flags=fcntl(s,F_GETFL,0); fcntl(s,F_SETFL,flags|O_NONBLOCK);
#endif
}

bool Game::init() {
    SetConfigFlags(FLAG_MSAA_4X_HINT | FLAG_WINDOW_RESIZABLE | FLAG_VSYNC_HINT);
    InitWindow(SCREEN_W,SCREEN_H,"NEON STRIKE 8P — C++ Edition");
    SetTargetFPS(120);
    InitAudioDevice();
    loadUIFont();
    local.id=0; local.name=playerName; local.colorIndex=0;
    camera.position={0,1.72f,0}; camera.target={0,1.72f,-1}; camera.up={0,1,0}; camera.fovy=76; camera.projection=CAMERA_PERSPECTIVE;
    makeArena();
    return IsWindowReady();
}

void Game::loadUIFont() {
    std::vector<int> codepoints;
    for(int c=32;c<=126;c++) codepoints.push_back(c);
    const std::string jpText="戦場へ。戦況を変えろ。ホストのIPアドレスを入力してEnter";
    for(size_t i=0;i<jpText.size();) {
        unsigned char c=(unsigned char)jpText[i];int cp=0;size_t bytes=1;
        if(c<0x80) cp=c;
        else if((c&0xE0)==0xC0 && i+1<jpText.size()){cp=((c&0x1F)<<6)|((unsigned char)jpText[i+1]&0x3F);bytes=2;}
        else if((c&0xF0)==0xE0 && i+2<jpText.size()){cp=((c&0x0F)<<12)|(((unsigned char)jpText[i+1]&0x3F)<<6)|((unsigned char)jpText[i+2]&0x3F);bytes=3;}
        else if((c&0xF8)==0xF0 && i+3<jpText.size()){cp=((c&0x07)<<18)|(((unsigned char)jpText[i+1]&0x3F)<<12)|(((unsigned char)jpText[i+2]&0x3F)<<6)|((unsigned char)jpText[i+3]&0x3F);bytes=4;}
        else cp='?';
        if(std::find(codepoints.begin(),codepoints.end(),cp)==codepoints.end())codepoints.push_back(cp);
        i+=bytes;
    }
    const char* candidates[] = {
#ifdef _WIN32
        "C:/Windows/Fonts/meiryo.ttc", "C:/Windows/Fonts/YuGothM.ttc", "C:/Windows/Fonts/msgothic.ttc",
#elif __APPLE__
        "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc", "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
#else
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", "/usr/share/fonts/truetype/fonts-japanese-gothic.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
#endif
        nullptr
    };
    for (int i=0;candidates[i];++i) {
        if (FileExists(candidates[i])) {
            font=LoadFontEx(candidates[i],48,codepoints.data(),(int)codepoints.size());
            if (font.texture.id!=0) { customFont=true; SetTextureFilter(font.texture,TEXTURE_FILTER_BILINEAR); break; }
        }
    }
}

void Game::drawText(const std::string& s, float x, float y, float size, Color c, bool center) {
    if (customFont) {
        Vector2 m=MeasureTextEx(font,s.c_str(),size,1);
        DrawTextEx(font,s.c_str(),Vector2{x-(center?m.x*.5f:0),y},size,1,c);
    } else {
        // ASCII fallback. Japanese strings are retained in the source/UI logic;
        // install a Japanese font to display them correctly.
        DrawText(s.c_str(),(int)(x-(center?MeasureText(s.c_str(),(int)size)*.5f:0)),(int)y,(int)size,c);
    }
}

void Game::loadProfile() {
    std::ifstream f("NEON_STRIKE_PROFILE.txt");
    if (!f) return;
    f>>profile.wins>>profile.kills>>profile.bossKills>>profile.superUses>>profile.matches>>profile.selectedSkin>>profile.bestScore;
    profile.selectedSkin=std::max(0,std::min(4,profile.selectedSkin));
}
void Game::saveProfile() {
    std::ofstream f("NEON_STRIKE_PROFILE.txt",std::ios::trunc);
    if (f) f<<profile.wins<<' '<<profile.kills<<' '<<profile.bossKills<<' '<<profile.superUses<<' '<<profile.matches<<' '<<profile.selectedSkin<<' '<<profile.bestScore<<'\n';
}
void Game::setToast(const std::string& s,float seconds) { toast=s; toastTime=seconds; }
void Game::sound(float freq,float duration,float volume) {
    if (!soundOn || !IsAudioDeviceReady()) return;
    // A compact synthesized click/beep without external audio files.
    static std::map<int,Sound> cache;
    int key=(int)freq;
    if (!cache.count(key)) {
        constexpr int sampleRate=22050, frames=2205;
        std::vector<short> samples(frames);
        for (int i=0;i<frames;i++) {
            float t=(float)i/sampleRate;
            float env=std::exp(-t*13.0f);
            float sample=std::sin(2*PI_F*freq*t)*env;
            samples[i]=(short)(sample*22000);
        }
        Wave w{}; w.frameCount=frames; w.sampleRate=sampleRate; w.sampleSize=16; w.channels=1; w.data=MemAlloc(frames*sizeof(short));
        std::memcpy(w.data,samples.data(),frames*sizeof(short));
        cache[key]=LoadSoundFromWave(w); UnloadWave(w);
    }
    SetSoundVolume(cache[key],clampf(volume/.045f,0.05f,1.0f));
    SetSoundPitch(cache[key],clampf(duration/.07f,.5f,1.8f));
    PlaySound(cache[key]);
}

Color Game::teamColor(int t) const {
    static const Color c[4]={{53,191,255,255},{255,79,104,255},{67,223,145,255},{255,211,78,255}};
    return c[std::max(0,std::min(3,t))];
}

bool Game::skinUnlocked(int i) const {
    if (i<=0) return true;
    const Skin& s=SKINS[i];
    return profile.kills>=s.unlockKills && profile.wins>=s.unlockWins && profile.superUses>=s.unlockSuper;
}
bool Game::stageUnlocked(int i) const {
    const Stage& s=STAGES[i];
    return profile.wins>=s.unlockWins && profile.kills>=s.unlockKills && profile.bossKills>=s.unlockBoss;
}
void Game::cycleSkin(int dir) {
    for (int n=0;n<5;n++) { skinIndex=(skinIndex+dir+5)%5; if(skinUnlocked(skinIndex)) break; }
    profile.selectedSkin=skinIndex; saveProfile();
}
void Game::cycleStage(int dir) {
    for (int n=0;n<4;n++) { stageIndex=(stageIndex+dir+4)%4; if(stageUnlocked(stageIndex)) break; }
}

void Game::drawTitle() {
    int sw=GetScreenWidth(), sh=GetScreenHeight();
    ClearBackground(Color{5,10,22,255});
    // Animated neon backdrop.
    for (int i=0;i<28;i++) {
        float x=(i*173.0f+std::fmod(elapsed*(18+i%5),sw+200))-100;
        float y=80+(i*97)%std::max(1,sh-160);
        DrawCircle((int)x,(int)y,1.5f+(i%3),withAlpha(i%2?SKYBLUE:MAGENTA,90));
    }
    DrawRectangleGradientV(0,0,sw,sh,Color{8,28,48,180},Color{9,8,25,235});
    DrawRectangleLinesEx(Rectangle{24,24,(float)sw-48,(float)sh-48},2,withAlpha(accent(),150));
    drawText("N E O N   S T R I K E",sw*.5f,45,clampf(sw*.040f,30,58),WHITE,true);
    drawText("8P  //  3D FIGHTING ARENA  //  C++ EDITION",sw*.5f,112,17,accent(),true);
    drawText("戦場へ。戦況を変えろ。",sw*.5f,153,23,Color{205,232,255,255},true);

    const char* modes[]={"1  CPU BATTLE","2  TUTORIAL","3  PRACTICE RANGE","4  BOSS ASSAULT","5  ONLINE 8P"};
    int panelW=std::min(880,sw-70), panelX=(sw-panelW)/2;
    int cardY=205, cardH=56;
    for(int i=0;i<5;i++) {
        int row=i/3, col=i%3;
        int cols=row==0?3:2;
        int w=(panelW-18*(cols-1))/cols;
        int x=panelX+col*(w+18), y=cardY+row*68;
        if(i==4) { w=(panelW-18)/2; x=panelX+(panelW+18)/2; }
        bool sel=(menuIndex==i);
        DrawRectangleRounded(Rectangle{(float)x,(float)y,(float)w,(float)cardH},.15f,8,sel?Color{17,83,115,245}:Color{10,25,43,230});
        DrawRectangleRoundedLinesEx(Rectangle{(float)x,(float)y,(float)w,(float)cardH},.15f,8,sel?3:1,sel?accent():Color{53,91,122,255});
        drawText(modes[i],x+w*.5f,y+17,16,sel?WHITE:Color{171,199,220,255},true);
    }

    int left=panelX, top=360, boxW=(panelW-18)/2;
    DrawRectangleRounded(Rectangle{(float)left,(float)top,(float)boxW,285},.06f,8,Color{7,20,35,230});
    DrawRectangleRoundedLines(Rectangle{(float)left,(float)top,(float)boxW,285},.06f,8,Color{45,105,143,255});
    drawText("MATCH CONFIGURATION",left+22,top+15,17,accent());
    const char* rules[]={"FREE FOR ALL","1 VS 1 DUEL","2 TEAMS","4 TEAMS"};
    drawText(std::string("RULE  [LEFT/RIGHT] : ")+rules[(int)rule],left+22,top+56,15,WHITE);
    drawText("CPU COUNT  [ - / + ] : "+std::to_string(cpuCount),left+22,top+91,15,WHITE);
    drawText("CPU LEVEL  [ PAGE DOWN/UP ] : "+std::to_string(cpuLevel)+" / 11",left+22,top+126,15,WHITE);
    drawText("TIME LIMIT  [T] : "+std::to_string(matchSeconds/60)+" MIN",left+22,top+161,15,WHITE);
    drawText("SCORE LIMIT [Y] : "+std::to_string(scoreLimit),left+22,top+196,15,WHITE);
    drawText("PLAYER TEAM [TAB] : "+std::to_string(local.team+1),left+22,top+231,15,WHITE);

    int rx=left+boxW+18;
    DrawRectangleRounded(Rectangle{(float)rx,(float)top,(float)boxW,285},.06f,8,Color{7,20,35,230});
    DrawRectangleRoundedLines(Rectangle{(float)rx,(float)top,(float)boxW,285},.06f,8,Color{45,105,143,255});
    drawText("PROFILE / STAGE",rx+22,top+15,17,Color{255,213,120,255});
    drawText("SKIN [ , / . ] : "+std::string(SKINS[skinIndex].name),rx+22,top+55,15,SKINS[skinIndex].color);
    std::string skinState=skinUnlocked(skinIndex)?"UNLOCKED":"LOCKED — KILLS/WINS/Z SKILL REQUIRED";
    drawText(skinState,rx+22,top+79,11,Color{164,191,211,255});
    drawText("STAGE [ K / L ] : "+std::string(STAGES[stageIndex].name),rx+22,top+115,15,accent());
    drawText(stageUnlocked(stageIndex)?"UNLOCKED":"LOCKED — PLAY MATCHES TO UNLOCK",rx+22,top+139,11,Color{164,191,211,255});
    drawText("RECORD  WINS "+std::to_string(profile.wins)+"  /  KILLS "+std::to_string(profile.kills),rx+22,top+177,13,WHITE);
    drawText("BOSSES "+std::to_string(profile.bossKills)+"  /  SUPER USES "+std::to_string(profile.superUses),rx+22,top+201,13,WHITE);
    drawText(std::string("SOUND [M] : ")+(soundOn?"ON":"OFF"),rx+22,top+239,13,soundOn?LIME:GRAY);

    if (mode==Mode::Online) {
        DrawRectangleRounded(Rectangle{(float)panelX,(float)top+302,(float)panelW,62},.08f,8,Color{19,18,40,235});
        drawText("ONLINE: H = HOST  |  J = JOIN  |  JOIN IP: "+joinIP,panelX+18,top+315,14,Color{201,177,255,255});
    } else {
        DrawRectangleRounded(Rectangle{(float)panelX,(float)top+302,(float)panelW,62},.08f,8,Color{8,22,38,230});
        drawText("ENTER = START   |   1-5 = MODE   |   ARROWS = SELECT / CHANGE",sw*.5f,top+316,14,accent(),true);
    }
    drawText("WASD MOVE  |  MOUSE AIM  |  LMB FIRE  |  RMB / E GUARD  |  F PUNCH  |  V KICK  |  SPACE DASH/JUMP",sw*.5f,sh-61,13,Color{164,194,215,255},true);
    drawText("R RELOAD  |  1-3 WEAPONS  |  G GRENADE  |  X SUPER  |  Q MELEE/GUN  |  ESC PAUSE",sw*.5f,sh-38,13,Color{125,163,190,255},true);
}

void Game::updateTitle() {
    if (IsKeyPressed(KEY_ONE)) menuIndex=0;
    if (IsKeyPressed(KEY_TWO)) menuIndex=1;
    if (IsKeyPressed(KEY_THREE)) menuIndex=2;
    if (IsKeyPressed(KEY_FOUR)) menuIndex=3;
    if (IsKeyPressed(KEY_FIVE)) menuIndex=4;
    if (IsKeyPressed(KEY_UP)) menuIndex=(menuIndex+4)%5;
    if (IsKeyPressed(KEY_DOWN)) menuIndex=(menuIndex+1)%5;
    if (IsKeyPressed(KEY_LEFT)) {
        if(menuIndex==0) rule=(Rule)(((int)rule+3)%4);
        else if(menuIndex==4) cycleStage(-1);
    }
    if (IsKeyPressed(KEY_RIGHT)) {
        if(menuIndex==0) rule=(Rule)(((int)rule+1)%4);
        else if(menuIndex==4) cycleStage(1);
    }
    if (IsKeyPressed(KEY_MINUS) || IsKeyPressed(KEY_KP_SUBTRACT)) cpuCount=std::max(1,cpuCount-1);
    if (IsKeyPressed(KEY_EQUAL) || IsKeyPressed(KEY_KP_ADD)) cpuCount=std::min(7,cpuCount+1);
    if (IsKeyPressed(KEY_PAGE_UP)) cpuLevel=std::min(11,cpuLevel+1);
    if (IsKeyPressed(KEY_PAGE_DOWN)) cpuLevel=std::max(1,cpuLevel-1);
    if (IsKeyPressed(KEY_T)) matchSeconds=(matchSeconds==180?300:matchSeconds==300?600:180);
    if (IsKeyPressed(KEY_Y)) scoreLimit=(scoreLimit==500?1000:scoreLimit==1000?2000:500);
    if (IsKeyPressed(KEY_TAB)) local.team=(local.team+1)%((rule==Rule::Teams4)?4:2);
    if (IsKeyPressed(KEY_COMMA)) cycleSkin(-1);
    if (IsKeyPressed(KEY_PERIOD)) cycleSkin(1);
    if (IsKeyPressed(KEY_K)) cycleStage(-1);
    if (IsKeyPressed(KEY_L)) cycleStage(1);
    if (IsKeyPressed(KEY_M)) { soundOn=!soundOn; if(soundOn)sound(680); }

    const Mode selectedModes[5]={Mode::CPU,Mode::Tutorial,Mode::Practice,Mode::Boss,Mode::Online};
    mode=selectedModes[menuIndex];
    if (IsKeyPressed(KEY_H) && mode==Mode::Online) { startHost(); if(networkActive)beginMatch(); }
    if (IsKeyPressed(KEY_J) && mode==Mode::Online) { state=State::JoinIP; joinIP.clear(); setToast("ホストのIPアドレスを入力してEnter",4); }
    if (IsKeyPressed(KEY_ENTER) && mode!=Mode::Online) beginMatch();
}

void Game::makeArena() {
    obstacles.clear();
    // twelve solid cover blocks around a central energy platform
    for(int i=0;i<12;i++) {
        float a=(float)i/12.0f*2*PI_F;
        float r=randf(16,35), sx=randf(2.2f,4.5f), sz=randf(2.2f,4.5f), h=randf(2.5f,5.7f);
        obstacles.push_back({v3(std::cos(a)*r,h*.5f,std::sin(a)*r),v3(sx,h,sz), i%3==0?Color{18,74,98,255}:i%3==1?Color{49,48,93,255}:Color{37,64,82,255},true});
    }
    // perimeter pylons
    for(int i=0;i<18;i++) {
        float a=(float)i/18*2*PI_F, r=57;
        obstacles.push_back({v3(std::cos(a)*r,8,std::sin(a)*r),v3(2.2f,16,2.2f),Color{15,38,61,255},false});
    }
}

Vector3 Game::findOpenPosition() {
    for(int tries=0;tries<100;tries++) {
        Vector3 p=v3(randf(-39,39),0,randf(-39,39));
        bool block=false;
        for(const auto& o:obstacles) if(o.solid && std::fabs(p.x-o.pos.x)<o.size.x*.5f+1.2f && std::fabs(p.z-o.pos.z)<o.size.z*.5f+1.2f) {block=true;break;}
        if(!block) return p;
    }
    return v3(0,0,0);
}

void Game::resetPlayer(Player& p,bool initial) {
    p.pos=findOpenPosition(); p.vel={0,0,0}; p.hp=100; p.shield=0; p.alive=true; p.respawn=0; p.guarding=false;
    if(initial) {p.score=0;p.kills=0;}
}

void Game::spawnBots() {
    bots.clear();
    int count=cpuCount;
    if(mode==Mode::CPU && rule==Rule::Duel) count=1;
    if(mode==Mode::Boss) count=8;
    if(mode==Mode::Practice) count=6;
    if(mode==Mode::Tutorial) count=4;
    if(mode==Mode::Online) count=0;
    for(int i=0;i<count;i++) {
        Player b; b.id=100+i; b.bot=true; b.name=(mode==Mode::Practice?"TARGET ":"CPU ")+std::to_string(i+1);
        b.colorIndex=i; b.boss=(mode==Mode::Boss && i<2); b.dummy=(mode==Mode::Practice || mode==Mode::Tutorial);
        b.hp=b.boss?550.0f:100.0f; b.pos=findOpenPosition(); b.yaw=randf(-PI_F,PI_F); b.aiThink=randf(.2f,1.2f); b.strafeSign=(i%2)?1.0f:-1.0f;
        if(isTeamMode()) b.team=(i+1)%teamCount();
        bots.push_back(b);
    }
}

void Game::beginMatch() {
    if (mode!=Mode::Online) stopNetwork();
    matchEnded=false; matchWon=false; overdrive=false; overdriveTimer=0;
    elapsed=0; matchElapsed=0; fireCd=reloadTimer=0; dashCd=dashTime=jumpVelocity=0;
    itemTimer=8;eventTimer=37;grenadeBoxTimer=24;boostSpeed=boostRapid=boostDamage=0;
    killsThisMatch=scoreThisMatch=bossKillsThisMatch=0;killFeed.clear();items.clear();projectiles.clear();particles.clear();
    ammo[0]=40;ammo[1]=8;ammo[2]=4;reserve[0]=160;reserve[1]=48;reserve[2]=20;weaponIndex=0;grenades=2;superCharge=(mode==Mode::Tutorial?100:0);
    tutorialStep=0;tutorialHits=0;
    local.name=playerName;local.colorIndex=skinIndex;local.id=(mode==Mode::Online&&!host)?localId:0;local.team=isTeamMode()?std::max(0,local.team)%teamCount():-1;
    resetPlayer(local,true); local.yaw=0;local.pitch=0; yaw=0;pitch=0;
    remotePlayers.clear();
    if(host) for(auto& kv:peers) { kv.second.p.score=0;kv.second.p.kills=0;resetPlayer(kv.second.p,true); }
    spawnBots();
    state=State::Playing;
    matchElapsed=0;
    captureMouse(true);
    setToast(mode==Mode::Online?"ONLINE MATCH — waiting for players":"FIGHT!",2.0f);
    sound(740,.08f,.05f);
}

void Game::endMatch(bool won) {
    if(matchEnded) return;
    matchEnded=true;matchWon=won;state=State::Result;captureMouse(false);
    if(won)profile.wins++;
    profile.matches++;
    profile.kills+=killsThisMatch;
    profile.bossKills+=bossKillsThisMatch;
    profile.bestScore=std::max(profile.bestScore,scoreThisMatch);
    saveProfile();unlockProgress();
    resultTitle=won?"VICTORY":"DEFEAT";
    sound(won?880:140,.28f,.06f);
}

void Game::unlockProgress() {
    for(int i=0;i<4;i++) if(stageUnlocked(i)) stageUnlockMask|=(1<<i);
}

Vector3 Game::lookDirection() const {
    float cp=std::cos(pitch);
    return Vector3Normalize(v3(std::sin(yaw)*cp,std::sin(pitch),-std::cos(yaw)*cp));
}

void Game::captureMouse(bool on) {
    if(on && !cursorCaptured) { DisableCursor(); cursorCaptured=true; firstMouse=true; }
    else if(!on && cursorCaptured) { EnableCursor(); cursorCaptured=false; }
}

void Game::resolveCollisions(Vector3& p) {
    p.x=clampf(p.x,-ARENA_LIMIT,ARENA_LIMIT);p.z=clampf(p.z,-ARENA_LIMIT,ARENA_LIMIT);
    for(const auto& o:obstacles) if(o.solid) {
        float hx=o.size.x*.5f+.52f, hz=o.size.z*.5f+.52f;
        float dx=p.x-o.pos.x,dz=p.z-o.pos.z;
        if(std::fabs(dx)<hx && std::fabs(dz)<hz) {
            float px=hx-std::fabs(dx), pz=hz-std::fabs(dz);
            if(px<pz) p.x=o.pos.x+(dx>=0?hx:-hx);
            else p.z=o.pos.z+(dz>=0?hz:-hz);
        }
    }
}

bool Game::isEnemy(const Player& a,const Player& b) const {
    if(a.id==b.id) return false;
    if(mode==Mode::Practice || mode==Mode::Tutorial) return b.dummy && !a.dummy;
    if(isTeamMode() && a.team>=0 && b.team>=0 && a.team==b.team) return false;
    return true;
}

Player* Game::findHitTarget(Vector3 origin,Vector3 dir,float range,int shooterId) {
    Player* best=nullptr;float bestAlong=range;
    auto test=[&](Player& p){
        if(!p.alive || p.id==shooterId) return;
        Player* shooter=&local;
        if(shooterId!=local.id) {
            for(auto& q:remotePlayers) if(q.id==shooterId) {shooter=&q;break;}
            for(auto& q:bots) if(q.id==shooterId) {shooter=&q;break;}
        }
        if(!isEnemy(*shooter,p)) return;
        Vector3 center=v3(p.pos.x,p.pos.y+(p.boss?2.1f:1.1f),p.pos.z);
        Vector3 to=Vector3Subtract(center,origin);float along=Vector3DotProduct(to,dir);
        if(along<0 || along>bestAlong) return;
        Vector3 closest=Vector3Add(origin,Vector3Scale(dir,along));
        float radius=p.boss?1.7f:.8f;
        if(Vector3Distance(closest,center)<=radius) {best=&p;bestAlong=along;}
    };
    for(auto& b:bots) test(b);
    for(auto& p:remotePlayers) test(p);
    for(auto& q:peers) test(q.second.p);
    if(local.id!=shooterId) test(local);
    return best;
}

void Game::addParticles(Vector3 at,Color color,int count,float power) {
    for(int i=0;i<count;i++) {
        Vector3 d=v3(randf(-1,1),randf(-.1f,1),randf(-1,1)); d=Vector3Scale(Vector3Normalize(d),randf(power*.2f,power));
        particles.push_back({at,d,color,randf(.18f,.55f),.55f,randf(.045f,.13f)});
    }
}

void Game::addKill(const std::string& killer,const std::string& victim) {
    killFeed.insert(killFeed.begin(),killer+"  >  "+victim);
    if(killFeed.size()>4) killFeed.pop_back();
}

void Game::damage(Player& target,float amount,Player* attacker) {
    if(!target.alive || amount<=0) return;
    if(target.guarding) {
        if(target.parryTimer>0) {
            amount=0; if(attacker) {attacker->hp-=12; addParticles(target.pos+v3(0,1.2f,0),SKYBLUE,15,8);}
            setToast("PERFECT PARRY!",1.0f);sound(980,.09f);return;
        }
        amount*=.32f;
    }
    int skin=std::max(0,std::min(4,skinIndex));
    if(&target==&local) amount/=SKINS[skin].defense;
    float absorbed=std::min(target.shield,amount);
    target.shield=std::max(0.0f,target.shield-absorbed);
    float remain=std::max(0.0f,amount-absorbed);
    target.hp-=remain;
    if(&target==&local) {damageFlash=.18f;shake=.12f;}
    addParticles(target.pos+v3(0,1.1f,0),target.boss?Color{255,65,100,255}:Color{80,225,255,255},5,3);
    if(target.hp<=0) {
        target.hp=0;target.alive=false;target.respawn=target.boss?7.0f:3.0f;
        if(attacker) {
            attacker->score+=target.boss?250:100;attacker->kills++;
            if(attacker->id==local.id) {killsThisMatch++;scoreThisMatch=local.score;superCharge=std::min(100,superCharge+18);if(target.boss){bossKillsThisMatch++;}setToast(target.boss?"BOSS ELIMINATED +250":"ELIMINATION +100",1.3f);}
            addKill(attacker->name,target.name);
        }
        addParticles(target.pos+v3(0,1,0),target.boss?MAGENTA:ORANGE,30,11);
        if(target.bot && !target.dummy) {
            items.push_back({target.pos+v3(0,.45f,0),ItemKind::Super,13,0});
        }
    }
}

void Game::fireWeapon() {
    if(state!=State::Playing || fireCd>0) return;
    if(reloadTimer>0) return;
    const Weapon& w=WEAPONS[weaponIndex];
    if(ammo[weaponIndex]<=0 && mode!=Mode::Practice) {reload();return;}
    if(mode!=Mode::Practice) ammo[weaponIndex]--;
    fireCd=w.rate*(boostRapid>0?.65f:1.0f);
    float damageScale=SKINS[skinIndex].attack*(boostDamage>0?1.35f:1.0f)*(overdrive?1.3f:1.0f);
    Vector3 origin=local.pos+v3(0,1.55f,0),dir=lookDirection();
    if(mode==Mode::Online && !host && networkActive && gotWelcome) { NetPacket a{};a.magic=NET_MAGIC;a.type=PK_ATTACK;a.id=(std::uint32_t)localId;a.yaw=yaw;a.pitch=pitch;a.value=weaponIndex;sendPacket(a); }
    if(w.rocket) {
        Vector3 vel=Vector3Scale(dir,27.0f);projectiles.push_back({origin+Vector3Scale(dir,1.1f),vel,w.damage*damageScale,3.3f,.3f,local.id,true,false});
        addParticles(origin,ORANGE,8,3);
    } else {
        for(int pellet=0;pellet<w.pellets;pellet++) {
            Vector3 shot=dir;
            shot.x+=randf(-w.spread,w.spread);shot.y+=randf(-w.spread,w.spread);shot.z+=randf(-w.spread,w.spread);shot=Vector3Normalize(shot);
            Player* target=findHitTarget(origin,shot,w.range,local.id);
            if(target) damage(*target,w.damage*damageScale*(w.pellets>1?1.0f:1.0f),&local);
            Vector3 end=target?target->pos+v3(0,1,0):origin+Vector3Scale(shot,w.range*.55f);
            addParticles(end,accent(),2,1.2f);
        }
    }
    sound(weaponIndex==1?245:weaponIndex==2?100:410,.045f,.045f);
}

void Game::reload() {
    if(mode==Mode::Practice || reloadTimer>0 || ammo[weaponIndex]>=WEAPONS[weaponIndex].mag || reserve[weaponIndex]<=0)return;
    reloadTimer=WEAPONS[weaponIndex].reload;setToast("RELOADING...",.8f);sound(290,.08f);
}

void Game::melee(bool kick) {
    float& cd=kick?meleeKickCd:meleePunchCd;
    if(cd>0 || state!=State::Playing)return;
    if(mode==Mode::Online&&!host&&networkActive&&gotWelcome){NetPacket a{};a.magic=NET_MAGIC;a.type=PK_ATTACK;a.id=(std::uint32_t)localId;a.yaw=yaw;a.pitch=pitch;a.value=kick?11:10;sendPacket(a);}
    cd=kick?.68f:.29f;
    Vector3 origin=local.pos+v3(0,1.1f,0),forward=lookDirection();
    float reach=kick?3.5f:2.55f;
    Player* target=findHitTarget(origin,forward,reach,local.id);
    if(target) {
        float base=kick?31.0f:17.0f;
        damage(*target,base*SKINS[skinIndex].attack*(overdrive?1.3f:1.0f),&local);
        target->vel=Vector3Add(target->vel,Vector3Scale(forward,kick?10:5));
        superCharge=std::min(100,superCharge+(kick?9:5));
        setToast(kick?"POWER KICK!":"PUNCH HIT!",.65f);
    }
    addParticles(origin+Vector3Scale(forward,reach*.7f),kick?ORANGE:SKYBLUE,8,3);
    sound(kick?180:330,.06f,.05f);
}

void Game::throwGrenade() {
    if(grenades<=0){setToast("NO GRENADES — FIND A SUPPLY CRATE",1.2f);return;}
    if(mode==Mode::Online&&!host&&networkActive&&gotWelcome){NetPacket a{};a.magic=NET_MAGIC;a.type=PK_ATTACK;a.id=(std::uint32_t)localId;a.yaw=yaw;a.pitch=pitch;a.value=13;sendPacket(a);}
    grenades--;
    Vector3 dir=lookDirection();
    projectiles.push_back({local.pos+v3(0,1.3f,0)+Vector3Scale(dir,.7f),Vector3Add(Vector3Scale(dir,15),v3(0,5,0)),125,2.2f,.24f,local.id,false,true});
    sound(240,.08f);
}

void Game::useSuper() {
    if(superCharge<100){setToast("SUPER NEEDS 100% CHARGE",.9f);return;}
    if(mode==Mode::Online&&!host&&networkActive&&gotWelcome){NetPacket a{};a.magic=NET_MAGIC;a.type=PK_ATTACK;a.id=(std::uint32_t)localId;a.yaw=yaw;a.pitch=pitch;a.value=12;sendPacket(a);}
    superCharge=0;profile.superUses++;saveProfile();
    Vector3 origin=local.pos;float radius=15;
    for(auto& b:bots) if(b.alive && Vector3Distance(origin,b.pos)<radius && isEnemy(local,b)) damage(b,145*SKINS[skinIndex].attack,&local);
    for(auto& p:remotePlayers) if(p.alive && Vector3Distance(origin,p.pos)<radius && isEnemy(local,p)) damage(p,145,&local);
    for(auto& q:peers) if(q.second.p.alive && Vector3Distance(origin,q.second.p.pos)<radius && isEnemy(local,q.second.p)) damage(q.second.p,145,&local);
    addParticles(origin+v3(0,1,0),SKINS[skinIndex].color,85,15);
    shake=.42f;setToast("NEON OVERDRIVE — SHOCKWAVE!",1.8f);sound(75,.3f,.08f);
}

void Game::explode(Vector3 at,float amount,float radius,int owner) {
    auto affect=[&](Player& p){
        if(!p.alive || p.id==owner)return;
        Player* attacker=&local;
        if(owner!=local.id) {
            for(auto& q:remotePlayers)if(q.id==owner)attacker=&q;
            for(auto& q:bots)if(q.id==owner)attacker=&q;
            for(auto& q:peers)if(q.second.p.id==owner)attacker=&q.second.p;
        }
        if(!isEnemy(*attacker,p))return;
        float d=Vector3Distance(at,p.pos+v3(0,1,0));if(d<radius)damage(p,amount*(1-d/radius),attacker);
    };
    for(auto& b:bots) affect(b);
    for(auto& p:remotePlayers) affect(p);
    for(auto& q:peers) affect(q.second.p);
    if(local.id!=owner) affect(local);
    addParticles(at,Color{255,130,55,255},40,12);shake=.25f;sound(95,.23f,.08f);
}

void Game::spawnItem() {
    ItemKind k=(ItemKind)randi(0,6);
    items.push_back({findOpenPosition()+v3(0,.55f,0),k,22,0});
}
void Game::applyItem(Player& p,ItemKind kind) {
    if(kind==ItemKind::Health)p.hp=std::min(100.0f,p.hp+45);
    if(kind==ItemKind::Shield)p.shield=std::min(100.0f,p.shield+55);
    if(kind==ItemKind::Speed)boostSpeed=10;
    if(kind==ItemKind::Rapid)boostRapid=10;
    if(kind==ItemKind::Damage)boostDamage=10;
    if(kind==ItemKind::Grenade)grenades=std::min(8,grenades+2);
    if(kind==ItemKind::Super)superCharge=std::min(100,superCharge+35);
    if(&p==&local)setToast("SUPPLY ACQUIRED",.85f);
    sound(820,.07f);
}

void Game::doRespawn(Player& p) {
    resetPlayer(p,false);
    if(&p==&local){p.hp=100;p.shield=0;setToast("RESPAWN",.7f);}
}

void Game::updateMovement(float dt) {
    Vector3 fwd=v3(std::sin(yaw),0,-std::cos(yaw));
    Vector3 right=v3(std::cos(yaw),0,std::sin(yaw));
    Vector3 move{0,0,0};
    if(IsKeyDown(KEY_W))move=Vector3Add(move,fwd);
    if(IsKeyDown(KEY_S))move=Vector3Subtract(move,fwd);
    if(IsKeyDown(KEY_D))move=Vector3Add(move,right);
    if(IsKeyDown(KEY_A))move=Vector3Subtract(move,right);
    if(len2(move)>0.01f)move=norm2(move);
    float speed=12.0f*SKINS[skinIndex].speed*(boostSpeed>0?1.45f:1.0f);
    if(IsKeyDown(KEY_LEFT_SHIFT))speed*=1.35f;
    if(dashTime>0){speed*=2.1f;dashTime=std::max(0.0f,dashTime-dt);}
    local.vel.x=move.x*speed;local.vel.z=move.z*speed;
    local.pos.x+=local.vel.x*dt;local.pos.z+=local.vel.z*dt;
    if(IsKeyPressed(KEY_SPACE) && dashCd<=0) {dashTime=.22f;dashCd=1.25f;local.pos=Vector3Add(local.pos,Vector3Scale(fwd,1.2f));addParticles(local.pos,accent(),10,4);sound(550,.06f);}
    if(IsKeyPressed(KEY_SPACE) && local.pos.y<=.01f)jumpVelocity=8.2f;
    jumpVelocity-=22*dt;local.pos.y=std::max(0.0f,local.pos.y+jumpVelocity*dt);if(local.pos.y<=0)jumpVelocity=0;
    resolveCollisions(local.pos);
    // Six jump pads around the arena center.
    static const Vector2 pads[]={{-14,-13},{14,-13},{-14,13},{14,13},{0,-28},{0,28}};
    for(auto pad:pads) if(std::hypot(local.pos.x-pad.x,local.pos.z-pad.y)<2.1f && local.pos.y<.2f) {jumpVelocity=13;setToast("JUMP PAD BOOST!",.65f);}
}

void Game::updateBots(float dt) {
    for(auto& b:bots) {
        if(!b.alive) {b.respawn-=dt;if(b.respawn<=0 && !b.boss) doRespawn(b);continue;}
        if(b.dummy) continue;
        Player* target=&local;float best=Vector3Distance(b.pos,local.pos);
        for(auto& other:bots) if(other.id!=b.id&&other.alive&&isEnemy(b,other)) {float d=Vector3Distance(b.pos,other.pos);if(d<best){best=d;target=&other;}}
        for(auto& p:remotePlayers)if(p.alive&&isEnemy(b,p)){float d=Vector3Distance(b.pos,p.pos);if(d<best){best=d;target=&p;}}
        Vector3 delta=Vector3Subtract(target->pos,b.pos);float dist=len2(delta);if(dist<.01f)continue;
        Vector3 dir=norm2(delta);b.yaw=std::atan2(dir.x,-dir.z);
        b.aiThink-=dt;
        if(b.aiThink<=0){b.aiThink=randf(.45f,1.2f);b.strafeSign=(randf(0,1)>.5f)?1.0f:-1.0f;}
        float level=1.0f+(cpuLevel-1)*.12f;float speed=(b.boss?5.3f:4.2f)*level;
        Vector3 move=dir;
        if(dist<11) {Vector3 side=v3(-dir.z,0,dir.x);move=Vector3Add(Vector3Scale(dir,.25f),Vector3Scale(side,b.strafeSign*.9f));}
        if(dist>7 || b.boss) {b.pos=Vector3Add(b.pos,Vector3Scale(norm2(move),speed*dt));}
        if(dist<30 && dist>3.0f && randf(0,1)<dt*(.65f+cpuLevel*.16f)) {
            Vector3 from=b.pos+v3(0,b.boss?3.0f:1.45f,0),to=target->pos+v3(0,1,0),d=Vector3Normalize(Vector3Subtract(to,from));
            projectiles.push_back({from,Vector3Scale(d,b.boss?27:23),b.boss?23.0f:10.0f+cpuLevel*1.7f,2.3f,.14f,b.id,false,false});
        }
        if(dist<2.8f && b.meleeCd<=0) {b.meleeCd=b.boss?1.0f:.9f;damage(*target,b.boss?23:8+cpuLevel*1.3f,&b);}
        b.meleeCd=std::max(0.0f,b.meleeCd-dt);resolveCollisions(b.pos);
    }
}

void Game::updateProjectiles(float dt) {
    for(size_t i=0;i<projectiles.size();) {
        Projectile& p=projectiles[i];p.life-=dt;
        if(p.grenade) {p.vel.y-=14*dt;p.pos=Vector3Add(p.pos,Vector3Scale(p.vel,dt));if(p.pos.y<.2f){p.pos.y=.2f;p.vel.y=std::fabs(p.vel.y)*.58f;p.vel.x*=.75f;p.vel.z*=.75f;}}
        else p.pos=Vector3Add(p.pos,Vector3Scale(p.vel,dt));
        bool hit=false;
        if(p.rocket||p.grenade) {
            if(p.life<=0) {explode(p.pos,p.damage,p.grenade?8.5f:7.0f,p.owner);hit=true;}
            for(auto& b:bots)if(b.alive&&b.id!=p.owner&&Vector3Distance(b.pos+v3(0,1,0),p.pos)<(b.boss?1.7f:1.0f)){explode(p.pos,p.damage,p.grenade?8.5f:7.0f,p.owner);hit=true;break;}
            for(auto& q:remotePlayers)if(q.alive&&q.id!=p.owner&&Vector3Distance(q.pos+v3(0,1,0),p.pos)<1.1f){explode(p.pos,p.damage,p.grenade?8.5f:7.0f,p.owner);hit=true;break;}
            for(auto& q:peers)if(q.second.p.alive&&q.second.p.id!=p.owner&&Vector3Distance(q.second.p.pos+v3(0,1,0),p.pos)<1.1f){explode(p.pos,p.damage,p.grenade?8.5f:7.0f,p.owner);hit=true;break;}
            if(local.id!=p.owner&&local.alive&&Vector3Distance(local.pos+v3(0,1,0),p.pos)<1.0f){explode(p.pos,p.damage,p.grenade?8.5f:7.0f,p.owner);hit=true;}
        } else {
            if(p.life<2.3f) {
                for(auto* target:{(Player*)nullptr}) (void)target;
                auto test=[&](Player& t){if(t.alive&&t.id!=p.owner&&Vector3Distance(t.pos+v3(0,1,0),p.pos)<(t.boss?1.7f:.8f)){Player* attacker=&local;if(p.owner!=local.id){for(auto& q:remotePlayers)if(q.id==p.owner)attacker=&q;for(auto& q:bots)if(q.id==p.owner)attacker=&q;for(auto& q:peers)if(q.second.p.id==p.owner)attacker=&q.second.p;}if(isEnemy(*attacker,t))damage(t,p.damage,attacker);hit=true;}};
                for(auto& b:bots)test(b);
                for(auto& q:remotePlayers)test(q);
                for(auto& q:peers)test(q.second.p);
                if(local.id!=p.owner)test(local);
            }
            if(p.life<=0)hit=true;
        }
        if(hit)projectiles.erase(projectiles.begin()+i);else ++i;
    }
}

void Game::updateItems(float dt) {
    itemTimer-=dt;eventTimer-=dt;grenadeBoxTimer-=dt;
    if(itemTimer<=0){spawnItem();itemTimer=randf(12,19);}
    if(eventTimer<=0){items.push_back({findOpenPosition()+v3(0,.6f,0),ItemKind::Grenade,30,0});eventTimer=randf(34,48);setToast("SUPPLY DROP INCOMING!",1.4f);}
    if(grenadeBoxTimer<=0){items.push_back({findOpenPosition()+v3(0,.5f,0),ItemKind::Grenade,24,0});grenadeBoxTimer=randf(24,35);}
    for(size_t i=0;i<items.size();) {
        Item& it=items[i];it.life-=dt;it.spin+=dt*1.6f;
        if(it.life<=0){items.erase(items.begin()+i);continue;}
        if(Vector3Distance(local.pos,it.pos)<1.55f){applyItem(local,it.kind);items.erase(items.begin()+i);continue;}
        bool taken=false;for(auto& b:bots)if(b.alive&&Vector3Distance(b.pos,it.pos)<1.2f){if(it.kind==ItemKind::Health)b.hp=std::min(b.boss?550.0f:100.0f,b.hp+30);taken=true;break;}
        if(taken){items.erase(items.begin()+i);continue;}++i;
    }
    boostSpeed=std::max(0.0f,boostSpeed-dt);boostRapid=std::max(0.0f,boostRapid-dt);boostDamage=std::max(0.0f,boostDamage-dt);
}

void Game::updateMatch(float dt) {
    matchElapsed+=dt;
    if(matchSeconds>0 && matchElapsed>=matchSeconds) {
        if(isTeamMode()) {int mine=0,enemy=0;for(auto& b:bots){if(b.team==local.team)mine+=b.score;else enemy+=b.score;}endMatch(local.score+mine>=enemy);}
        else {int best=local.score;for(auto& b:bots)best=std::max(best,b.score);endMatch(local.score>=best);}
        return;
    }
    if(matchSeconds-matchElapsed<=30 && !overdrive) {overdrive=true;overdriveTimer=30;setToast("SUDDEN DEATH — OVERDRIVE!",2);sound(120,.3f);}
    if(scoreLimit>0) {
        if(isTeamMode()) {
            int mine=local.score, bestEnemy=0;
            for(auto& b:bots) { if(b.team==local.team) mine+=b.score; else bestEnemy=std::max(bestEnemy,b.score); }
            if(mine>=scoreLimit || bestEnemy>=scoreLimit) { endMatch(mine>=bestEnemy); return; }
        } else {
            int best=local.score;
            for(auto& b:bots) best=std::max(best,b.score);
            for(auto& p:remotePlayers) best=std::max(best,p.score);
            for(auto& p:peers) best=std::max(best,p.second.p.score);
            if(best>=scoreLimit) { endMatch(local.score>=best); return; }
        }
    }
    if(mode==Mode::Tutorial && tutorialStep<8) {
        if(tutorialStep==0 && (IsKeyDown(KEY_W)||IsKeyDown(KEY_A)||IsKeyDown(KEY_S)||IsKeyDown(KEY_D)))tutorialStep++;
        else if(tutorialStep==1 && local.pos.y>.5f) tutorialStep++;
        else if(tutorialStep==2 && IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) tutorialStep++;
        else if(tutorialStep==3 && IsKeyPressed(KEY_R)) tutorialStep++;
        else if(tutorialStep==4 && IsKeyPressed(KEY_F)) tutorialStep++;
        else if(tutorialStep==5 && IsKeyPressed(KEY_E)) tutorialStep++;
        else if(tutorialStep==6 && IsKeyPressed(KEY_G)) tutorialStep++;
        else if(tutorialStep==7 && IsKeyPressed(KEY_X)) tutorialStep++;
        if(tutorialStep>=8)setToast("TUTORIAL COMPLETE — ENTER TO CONTINUE",3);
    }
}

void Game::handleInput(float dt) {
    if(IsKeyPressed(KEY_ESCAPE)){state=State::Paused;captureMouse(false);return;}
    Vector2 md=GetMouseDelta();
    if(cursorCaptured) {yaw+=md.x*.0025f;pitch-=md.y*.0022f;pitch=clampf(pitch,-1.42f,1.42f);}
    else if(IsMouseButtonDown(MOUSE_BUTTON_RIGHT)) {yaw+=md.x*.0025f;pitch-=md.y*.0022f;pitch=clampf(pitch,-1.42f,1.42f);}

    if(IsMouseButtonDown(MOUSE_BUTTON_LEFT))fireWeapon();
    if(IsMouseButtonPressed(MOUSE_BUTTON_RIGHT))local.guarding=true;
    if(IsMouseButtonReleased(MOUSE_BUTTON_RIGHT))local.guarding=false;
    if(IsKeyDown(KEY_E))local.guarding=true;else if(!IsMouseButtonDown(MOUSE_BUTTON_RIGHT))local.guarding=false;
    if(local.guarding&&!guardWasDown){parryWindow=.25f;local.parryTimer=.25f;sound(650,.045f);}
    guardWasDown=local.guarding;
    if(IsKeyPressed(KEY_F))melee(false);
    if(IsKeyPressed(KEY_V))melee(true);
    if(IsKeyPressed(KEY_Q))setToast("GUN / MELEE: F PUNCH, V KICK",.9f);
    if(IsKeyPressed(KEY_R))reload();
    if(IsKeyPressed(KEY_ONE))weaponIndex=0;
    if(IsKeyPressed(KEY_TWO))weaponIndex=1;
    if(IsKeyPressed(KEY_THREE))weaponIndex=2;
    if(IsKeyPressed(KEY_G))throwGrenade();
    if(IsKeyPressed(KEY_X))useSuper();
    if(IsKeyPressed(KEY_SPACE)&&dashCd<=0){dashTime=.22f;dashCd=1.25f;jumpVelocity=std::max(jumpVelocity,4.0f);}
    if(IsKeyPressed(KEY_F1)){soundOn=!soundOn;setToast(soundOn?"SOUND ON":"SOUND OFF");}
    if(IsKeyPressed(KEY_F2)){captureMouse(!cursorCaptured);}
    (void)dt;
}

void Game::update(float dt) {
    elapsed+=dt;toastTime=std::max(0.0f,toastTime-dt);local.parryTimer=std::max(0.0f,local.parryTimer-dt);fireCd=std::max(0.0f,fireCd-dt);dashCd=std::max(0.0f,dashCd-dt);parryWindow=std::max(0.0f,parryWindow-dt);hitFlash=std::max(0.0f,hitFlash-dt);damageFlash=std::max(0.0f,damageFlash-dt);shake=std::max(0.0f,shake-dt);
    if(state==State::Title){updateTitle();return;}
    if(state==State::JoinIP) {
        int ch=GetCharPressed();while(ch>0){if((ch>='0'&&ch<='9')||ch=='.'||ch==':'){if(joinIP.size()<45)joinIP.push_back((char)ch);}ch=GetCharPressed();}
        if(IsKeyPressed(KEY_BACKSPACE)&&!joinIP.empty())joinIP.pop_back();
        if(IsKeyPressed(KEY_ENTER)) startJoin();
        if(IsKeyPressed(KEY_ESCAPE)) state=State::Title;
        return;
    }
    if(state==State::Paused) {
        if(IsKeyPressed(KEY_ESCAPE)||IsKeyPressed(KEY_ENTER)){state=State::Playing;captureMouse(true);}
        if(IsKeyPressed(KEY_BACKSPACE)){stopNetwork();state=State::Title;}
        return;
    }
    if(state==State::Result) {
        if(IsKeyPressed(KEY_ENTER)){beginMatch();}
        if(IsKeyPressed(KEY_BACKSPACE)||IsKeyPressed(KEY_ESCAPE)){state=State::Title;stopNetwork();}
        return;
    }
    if(state!=State::Playing)return;
    handleInput(dt);
    if(state!=State::Playing)return;
    updateMovement(dt);updateBots(dt);updateItems(dt);updateProjectiles(dt);updateMatch(dt);updateNetwork(dt);
    if(host) {
        for(auto& kv:peers) {
            Player& p=kv.second.p;
            p.parryTimer=std::max(0.0f,p.parryTimer-dt);
            if(!p.alive) {p.respawn-=dt;if(p.respawn<=0)resetPlayer(p,false);}
            else {
                for(size_t i=0;i<items.size();++i) if(Vector3Distance(p.pos,items[i].pos)<1.35f) {
                    ItemKind k=items[i].kind;
                    if(k==ItemKind::Health)p.hp=std::min(100.0f,p.hp+45);
                    if(k==ItemKind::Shield)p.shield=std::min(100.0f,p.shield+55);
                    if(k==ItemKind::Grenade){} // client owns grenade inventory
                    items.erase(items.begin()+i);break;
                }
            }
        }
    }
    for(auto& p:particles){p.life-=dt;p.pos=Vector3Add(p.pos,Vector3Scale(p.vel,dt));p.vel.y-=4*dt;}
    particles.erase(std::remove_if(particles.begin(),particles.end(),[](const Particle& p){return p.life<=0;}),particles.end());
    if(reloadTimer>0){reloadTimer-=dt;if(reloadTimer<=0){int need=WEAPONS[weaponIndex].mag-ammo[weaponIndex],take=std::min(need,reserve[weaponIndex]);ammo[weaponIndex]+=take;reserve[weaponIndex]-=take;}}
    if(local.hp<=0 && local.alive){local.alive=false;local.respawn=3;}
    if(!local.alive){local.respawn-=dt;if(local.respawn<=0)doRespawn(local);}
}

void Game::drawAvatar(const Player& p) {
    if(!p.alive)return;
    Color body=p.boss?Color{255,48,92,255}:p.remote?Color{120,150,255,255}:p.bot?Color{255,87,115,255}:SKINS[skinIndex].color;
    if(p.team>=0)body=teamColor(p.team);
    float s=p.boss?1.75f:1.0f;
    Vector3 base=p.pos;
    DrawCubeV(base+v3(0,.95f*s,0),v3(.78f*s,1.15f*s,.48f*s),body);
    DrawCubeV(base+v3(0,1.78f*s,0),v3(.54f*s,.54f*s,.54f*s),Color{195,220,235,255});
    DrawCubeV(base+v3(0,1.8f*s,-.29f*s),v3(.48f*s,.13f*s,.08f*s),accent());
    DrawCubeV(base+v3(-.5f*s,1.05f*s,0),v3(.2f*s,.72f*s,.22f*s),body);
    DrawCubeV(base+v3(.5f*s,1.05f*s,0),v3(.2f*s,.72f*s,.22f*s),body);
    DrawCubeV(base+v3(-.22f*s,.34f*s,0),v3(.24f*s,.65f*s,.27f*s),Color{32,49,70,255});
    DrawCubeV(base+v3(.22f*s,.34f*s,0),v3(.24f*s,.65f*s,.27f*s),Color{32,49,70,255});
    DrawCubeV(base+v3(0,1.25f*s,.37f*s),v3(.55f*s,.57f*s,.2f*s),Color{22,37,56,255});
    DrawCubeWiresV(base+v3(0,.95f*s,0),v3(.81f*s,1.18f*s,.5f*s),withAlpha(WHITE,90));
    if(p.boss){DrawSphere(base+v3(0,3.2f,0),.35f,Color{255,80,115,180});DrawSphereWires(base+v3(0,3.2f,0),.6f,8,8,ORANGE);}
    // HP bar
    float hp=p.hp/(p.boss?550.0f:100.0f);Vector3 bar=base+v3(0,p.boss?4.1f:2.65f,0);
    DrawCubeV(bar,v3(p.boss?3.2f:1.7f,.075f,.06f),Color{35,40,56,255});
    DrawCubeV(bar+v3(-(p.boss?1.6f:.85f)*(1-hp),.01f,0),v3((p.boss?3.2f:1.7f)*clampf(hp,0,1),.085f,.07f),p.boss?RED:LIME);
}

void Game::drawWorld() {
    const Stage& st=STAGES[stageIndex];
    ClearBackground(st.sky);
    DrawPlane(v3(0,-.12f,0),Vector2{120,120},st.floor);
    DrawGrid(120,1.0f);
    // outer arena wall segments
    for(int i=0;i<4;i++) {
        float a=i*PI_F*.5f;
        Vector3 p=v3(std::sin(a)*49,4,std::cos(a)*49);
        DrawCubeV(p,v3(98,8,1.4f),st.wall);
        DrawCubeWiresV(p,v3(98,8,1.4f),withAlpha(st.accent,170));
    }
    for(const auto& o:obstacles) {
        if(o.pos.y>6 && !o.solid)continue;
        DrawCubeV(o.pos,o.size,o.color);
        DrawCubeWiresV(o.pos,o.size,withAlpha(st.accent,100));
    }
    // Six jump pads.
    const Vector2 pads[]={{-14,-13},{14,-13},{-14,13},{14,13},{0,-28},{0,28}};
    for(auto pad:pads){DrawCylinder(v3(pad.x,.16f,pad.y),2.15f,2.15f,.32f,32,Color{18,79,116,255});DrawCylinderWires(v3(pad.x,.17f,pad.y),2.2f,2.2f,.34f,32,st.accent);}
    DrawCylinder(v3(0,.17f,0),7.6f,7.6f,.35f,48,Color{23,60,93,255});
    DrawCylinderWires(v3(0,.19f,0),7.8f,7.8f,.4f,48,st.accent);
    float pulse=1+std::sin(elapsed*2.7f)*.13f;
    DrawSphere(v3(0,5,0),2.3f*pulse,st.accent);
    DrawSphereWires(v3(0,5,0),2.8f*pulse,12,12,WHITE);
    for(int i=0;i<8;i++){float a=i*PI_F/4;DrawSphere(v3(std::cos(a)*9,4+std::sin(elapsed*2+i)*.4f,std::sin(a)*9),.22f, i%2?MAGENTA:SKYBLUE);}

    for(const auto& p:projectiles)DrawSphere(p.pos,p.radius,p.grenade?ORANGE:p.rocket?Color{255,110,45,255}:Color{93,237,255,255});
    for(const auto& it:items){Color c=YELLOW;switch(it.kind){case ItemKind::Health:c=LIME;break;case ItemKind::Shield:c=SKYBLUE;break;case ItemKind::Speed:c=ORANGE;break;case ItemKind::Rapid:c=GOLD;break;case ItemKind::Damage:c=RED;break;case ItemKind::Grenade:c=VIOLET;break;case ItemKind::Super:c=MAGENTA;break;}Vector3 pos=it.pos+v3(0,std::sin(it.spin*2)*.15f,0);DrawCubeV(pos,v3(.65f,.65f,.65f),c);DrawCubeWiresV(pos,v3(.83f,.83f,.83f),WHITE);}
    for(const auto& b:bots)drawAvatar(b);
    for(const auto& p:remotePlayers)drawAvatar(p);
    for(const auto& q:peers)drawAvatar(q.second.p);
    for(const auto& p:particles)DrawSphere(p.pos,p.size*clampf(p.life/p.maxLife,0,1),withAlpha(p.color,(unsigned char)(255*clampf(p.life/p.maxLife,0,1))));

    // First-person weapon silhouette.
    Vector3 gunPos=camera.position+Vector3Scale(lookDirection(),.72f)+v3(.38f,-.32f,0);
    Color gun=weaponIndex==0?Color{55,95,125,255}:weaponIndex==1?Color{95,74,130,255}:Color{120,75,55,255};
    DrawCubeV(gunPos,v3(.19f,.18f,.75f),gun);
    DrawCubeV(gunPos+v3(0,-.02f,-.38f),v3(.12f,.12f,.38f),accent());
}

void Game::drawLeaderboard() {
    int x=GetScreenWidth()-230,y=22;
    DrawRectangleRounded(Rectangle{(float)x,(float)y,205,190},.08f,8,Color{5,16,30,210});
    drawText("RANKING",x+16,y+12,14,accent());
    std::vector<const Player*> rank;rank.push_back(&local);for(auto& b:bots)if(!b.dummy)rank.push_back(&b);for(auto& p:remotePlayers)rank.push_back(&p);for(auto& q:peers)rank.push_back(&q.second.p);
    std::sort(rank.begin(),rank.end(),[](auto a,auto b){return a->score>b->score;});
    for(size_t i=0;i<std::min<size_t>(6,rank.size());i++) {
        Color c=rank[i]->id==local.id?GOLD:WHITE;
        drawText(std::to_string(i+1)+"  "+rank[i]->name.substr(0,13),x+13,y+38+(int)i*23,12,c);
        drawText(std::to_string(rank[i]->score),x+181,y+38+(int)i*23,12,c,true);
    }
}

void Game::drawHUD() {
    int w=GetScreenWidth(),h=GetScreenHeight();
    // Crosshair
    int cx=w/2,cy=h/2;Color cross=withAlpha(WHITE,230);
    DrawLine(cx-13,cy,cx-4,cy,cross);DrawLine(cx+4,cy,cx+13,cy,cross);DrawLine(cx,cy-13,cx,cy-4,cross);DrawLine(cx,cy+4,cx,cy+13,cross);DrawCircleLines(cx,cy,3,accent());
    // Top-left combat vitals
    DrawRectangleRounded(Rectangle{17,17,245,126},.08f,8,Color{4,16,30,220});
    drawText("HP  "+std::to_string((int)std::max(0.0f,local.hp)),31,27,22,WHITE);
    DrawRectangle(31,58,205,10,Color{32,47,64,255});DrawRectangle(31,58,(int)(205*clampf(local.hp/100,0,1)),10,LIME);
    drawText("SHIELD  "+std::to_string((int)local.shield),31,76,13,SKYBLUE);
    DrawRectangle(31,99,205,7,Color{32,47,64,255});DrawRectangle(31,99,(int)(205*clampf(local.shield/100,0,1)),7,SKYBLUE);
    drawText("SCORE  "+std::to_string(local.score)+"    KILLS  "+std::to_string(local.kills),31,116,12,GOLD);

    // Top center match timer / team score
    int sec=std::max(0,matchSeconds-(int)matchElapsed);
    std::string timer=std::to_string(sec/60)+":"+(sec%60<10?"0":"")+std::to_string(sec%60);
    DrawRectangleRounded(Rectangle{w*.5f-92,17,184,57},.12f,8,Color{4,16,30,220});
    drawText(timer,w*.5f,22,28,overdrive?RED:WHITE,true);
    drawText("TARGET  "+std::to_string(scoreLimit),w*.5f,51,10,accent(),true);
    if(isTeamMode()) {
        teamScores.fill(0);
        if(local.team>=0) teamScores[local.team]+=local.score;
        for(auto& b:bots) if(b.team>=0) teamScores[b.team]+=b.score;
        for(auto& p:remotePlayers) if(p.team>=0) teamScores[p.team]+=p.score;
        for(auto& p:peers) if(p.second.p.team>=0) teamScores[p.second.p.team]+=p.second.p.score;
        for(int t=0;t<teamCount();t++)drawText("T"+std::to_string(t+1)+" "+std::to_string(teamScores[t]),w*.5f-65+t*45,83,11,teamColor(t),true);
    }
    // bottom center weapon and abilities
    DrawRectangleRounded(Rectangle{w*.5f-220,(float)h-105.0f,440,82},.1f,8,Color{4,16,30,225});
    drawText(WEAPONS[weaponIndex].name,w*.5f,h-96,14,accent(),true);
    drawText(std::to_string(ammo[weaponIndex])+" / "+std::to_string(reserve[weaponIndex]),w*.5f,h-68,26,WHITE,true);
    drawText("GRENADES "+std::to_string(grenades)+"   SUPER "+std::to_string(superCharge)+"%",w*.5f,h-37,12,GOLD,true);
    DrawRectangle(w*.5f-95,h-20,190,5,Color{40,47,61,255});DrawRectangle(w*.5f-95,h-20,(int)(190*superCharge/100.0f),5,MAGENTA);

    // Kill feed and top-right ranking
    for(size_t i=0;i<killFeed.size();i++)drawText(killFeed[i],20,168+(int)i*22,12,Color{235,245,255,230});
    drawLeaderboard();
    if(overdrive) drawText("SUDDEN DEATH  //  DAMAGE x1.3",w*.5f,140,15,RED,true);
    if(mode==Mode::Tutorial)drawText("TUTORIAL STEP "+std::to_string(std::min(8,tutorialStep)+1)+" / 8",w*.5f,170,15,GOLD,true);
    if(mode==Mode::Online)drawText(host?"HOST  //  UDP PORT 28470":"ONLINE CLIENT  //  "+joinIP,20,h-88,11,Color{200,180,255,255});
    if(toastTime>0){DrawRectangleRounded(Rectangle{w*.5f-250, h*.19f,500,38},.3f,12,Color{6,21,38,225});DrawRectangleRoundedLines(Rectangle{w*.5f-250,h*.19f,500,38},.3f,12,accent());drawText(toast,w*.5f,h*.19f+9,15,WHITE,true);}
    if(damageFlash>0)DrawRectangleGradientV(0,0,w,h,withAlpha(RED,(unsigned char)(damageFlash*80)),withAlpha(BLACK,0));
    drawText("WASD MOVE  |  MOUSE AIM  |  LMB FIRE  |  RMB/E GUARD  |  F PUNCH  V KICK  SPACE DASH/JUMP  R RELOAD  G GRENADE  X SUPER",w*.5f,h-12,10,Color{159,189,211,210},true);
}

void Game::drawOverlay() {
    int w=GetScreenWidth(),h=GetScreenHeight();
    if(state==State::Paused) {
        DrawRectangle(0,0,w,h,Color{0,5,14,190});
        drawText("PAUSED",w*.5f,h*.35f,54,WHITE,true);
        drawText("ENTER / ESC : RESUME",w*.5f,h*.48f,20,accent(),true);
        drawText("BACKSPACE : RETURN TO TITLE",w*.5f,h*.54f,16,Color{170,195,215,255},true);
    } else if(state==State::Result) {
        DrawRectangle(0,0,w,h,Color{0,4,12,215});
        drawText(resultTitle,w*.5f,h*.29f,70,matchWon?GOLD:Color{255,105,130,255},true);
        drawText("SCORE  "+std::to_string(local.score)+"      KILLS  "+std::to_string(killsThisMatch),w*.5f,h*.43f,25,WHITE,true);
        drawText("MATCH TIME  "+std::to_string((int)matchElapsed)+" SEC",w*.5f,h*.49f,17,accent(),true);
        drawText("ENTER : PLAY AGAIN",w*.5f,h*.61f,21,WHITE,true);
        drawText("BACKSPACE / ESC : TITLE",w*.5f,h*.67f,16,Color{170,195,215,255},true);
    } else if(!local.alive) {
        DrawRectangle(0,0,w,h,Color{0,0,0,110});drawText("RESPAWNING...",w*.5f,h*.43f,30,WHITE,true);
    }
}

void Game::render() {
    if(state==State::Title){BeginDrawing();drawTitle();EndDrawing();return;}
    if(state==State::JoinIP){BeginDrawing();ClearBackground(Color{5,10,22,255});drawText("JOIN ONLINE HOST",GetScreenWidth()*.5f,GetScreenHeight()*.3f,36,WHITE,true);drawText("HOST IP ADDRESS",GetScreenWidth()*.5f,GetScreenHeight()*.42f,18,accent(),true);DrawRectangle(GetScreenWidth()*.5f-250,GetScreenHeight()*.48f,500,52,Color{10,30,50,255});drawText(joinIP,GetScreenWidth()*.5f,GetScreenHeight()*.49f,22,WHITE,true);drawText("TYPE IP + ENTER  |  ESC CANCEL",GetScreenWidth()*.5f,GetScreenHeight()*.59f,15,GRAY,true);EndDrawing();return;}
    camera.position=local.pos+v3(0,1.72f+local.pos.y,0);camera.target=Vector3Add(camera.position,lookDirection());camera.up=v3(0,1,0);
    BeginDrawing();BeginMode3D(camera);drawWorld();EndMode3D();drawHUD();drawOverlay();EndDrawing();
}

// ------------------------------- UDP ONLINE -------------------------------
bool Game::sameAddress(const sockaddr_in& a,const sockaddr_in& b) const {return a.sin_addr.s_addr==b.sin_addr.s_addr && a.sin_port==b.sin_port;}
void Game::sendPacket(const NetPacket& p,const sockaddr_in* to) {
    if(sock==BAD_SOCKET)return;
    const sockaddr_in* dest=to?to:(host?nullptr:&serverAddr);
    if(host && !dest)return;
    if(dest)sendto(sock,(const char*)&p,sizeof(NetPacket),0,(const sockaddr*)dest,sizeof(sockaddr_in));
}
void Game::startHost() {
    stopNetwork();
    bool started=false;initSocketRuntime(started);
#ifdef _WIN32
    winsockStarted=started;
#endif
    sock=socket(AF_INET,SOCK_DGRAM,IPPROTO_UDP);
    if(sock==BAD_SOCKET){status="SOCKET ERROR";setToast("Could not create UDP socket",2);return;}
    sockaddr_in addr{};addr.sin_family=AF_INET;addr.sin_addr.s_addr=htonl(INADDR_ANY);addr.sin_port=htons(NET_PORT);
    if(bind(sock,(sockaddr*)&addr,sizeof(addr))<0){closeSocket(sock);sock=BAD_SOCKET;setToast("PORT 28470 IS BUSY",2);return;}
    makeNonBlocking(sock);host=true;networkActive=true;localId=0;status="HOST READY — PORT 28470";setToast("HOST CREATED — share your public/LAN IP",3);
}
void Game::startJoin() {
    stopNetwork();bool started=false;initSocketRuntime(started);
#ifdef _WIN32
    winsockStarted=started;
#endif
    sock=socket(AF_INET,SOCK_DGRAM,IPPROTO_UDP);
    if(sock==BAD_SOCKET){setToast("SOCKET ERROR",2);state=State::Title;return;}
    makeNonBlocking(sock);serverAddr={};serverAddr.sin_family=AF_INET;serverAddr.sin_port=htons(NET_PORT);
    if(inet_pton(AF_INET,joinIP.c_str(),&serverAddr.sin_addr)!=1){setToast("INVALID IP ADDRESS",2);state=State::Title;stopNetwork();return;}
    host=false;networkActive=true;gotWelcome=false;localId=999;state=State::Playing;beginMatch();
}
void Game::stopNetwork() {
    if(networkActive && sock!=BAD_SOCKET) {NetPacket p{};p.magic=NET_MAGIC;p.type=PK_BYE;p.id=localId;sendPacket(p);}
    closeSocket(sock);sock=BAD_SOCKET;networkActive=false;host=false;gotWelcome=false;peers.clear();remotePlayers.clear();
#ifdef _WIN32
    if(winsockStarted){WSACleanup();winsockStarted=false;}
#endif
}
void Game::sendSnapshot(const sockaddr_in& to) {
    NetPacket out{};out.magic=NET_MAGIC;out.type=PK_SNAPSHOT;out.id=localId;
    auto add=[&](const Player& p){if(out.count>=MAX_PLAYERS)return;WirePlayer& w=out.players[out.count++];w.id=(std::uint32_t)p.id;w.x=p.pos.x;w.z=p.pos.z;w.yaw=p.yaw;w.pitch=p.pitch;w.hp=p.hp;w.score=p.score;w.kills=p.kills;w.team=p.team;std::strncpy(w.name,p.name.c_str(),15);w.flags=(p.alive?1:0)|(p.boss?2:0);};
    add(local);for(auto& kv:peers)add(kv.second.p);
    sendto(sock,(const char*)&out,sizeof(out),0,(const sockaddr*)&to,sizeof(to));
}
void Game::processRemoteAttack(const NetPacket& p) {
    auto it=peers.find(p.id);if(it==peers.end())return;
    Player& shooter=it->second.p;
    if(!shooter.alive)return;
    float cp=std::cos(p.pitch);
    Vector3 dir=Vector3Normalize(v3(std::sin(p.yaw)*cp,std::sin(p.pitch),-std::cos(p.yaw)*cp));
    Vector3 origin=shooter.pos+v3(0,1.45f,0);
    if(p.value==12) {
        auto blast=[&](Player& target){if(target.alive&&isEnemy(shooter,target)&&Vector3Distance(shooter.pos,target.pos)<15)damage(target,145,&shooter);};
        blast(local);for(auto& q:peers)if(q.first!=p.id)blast(q.second.p);return;
    }
    if(p.value==13) {
        Vector3 launch=origin+Vector3Scale(dir,.8f);
        projectiles.push_back({launch,Vector3Add(Vector3Scale(dir,14),v3(0,4,0)),125,2.2f,.24f,shooter.id,false,true});return;
    }
    if(p.value==10 || p.value==11) {
        float reach=p.value==11?3.5f:2.55f;Player* best=nullptr;float along=reach;
        auto test=[&](Player& target){if(!target.alive||!isEnemy(shooter,target))return;Vector3 c=target.pos+v3(0,1.1f,0),to=Vector3Subtract(c,origin);float a=Vector3DotProduct(to,dir);if(a<0||a>along)return;Vector3 q=Vector3Add(origin,Vector3Scale(dir,a));if(Vector3Distance(q,c)<(target.boss?1.7f:.8f)){best=&target;along=a;}};
        test(local);for(auto& q:peers)if(q.first!=p.id)test(q.second.p);
        if(best) damage(*best,p.value==11?31.0f:17.0f,&shooter);
        return;
    }
    int wi=std::max(0,std::min(2,p.value));const Weapon& w=WEAPONS[wi];
    Player* best=nullptr;float along=w.range;
    auto test=[&](Player& t){if(!t.alive||t.id==shooter.id||!isEnemy(shooter,t))return;Vector3 c=t.pos+v3(0,t.boss?2.1f:1.1f,0),to=Vector3Subtract(c,origin);float a=Vector3DotProduct(to,dir);if(a<0||a>along)return;Vector3 q=Vector3Add(origin,Vector3Scale(dir,a));if(Vector3Distance(q,c)<(t.boss?1.7f:.85f)){best=&t;along=a;}};
    test(local);for(auto& q:peers)if(q.first!=p.id)test(q.second.p);
    if(best)damage(*best,w.damage*(w.rocket?1.0f:1.0f),&shooter);
}
void Game::handlePacket(const NetPacket& p,const sockaddr_in& from) {
    if(p.magic!=NET_MAGIC)return;
    if(host) {
        if(p.type==PK_HELLO) {
            auto it=peers.end();for(auto i=peers.begin();i!=peers.end();++i)if(sameAddress(i->second.addr,from)){it=i;break;}
            if(it==peers.end()) {
                if(peers.size()>=MAX_PLAYERS-1)return;
                std::uint32_t id=nextPeerId++;
                Peer peer{};peer.addr=from;peer.p.id=(int)id;peer.p.remote=true;peer.p.name=std::string(p.name);if(peer.p.name.empty())peer.p.name="PLAYER";peer.p.pos=findOpenPosition();peer.p.hp=100;peer.p.alive=true;peer.p.team=isTeamMode()?(id%teamCount()):-1;peer.lastSeen=elapsed;
                peers[id]=peer;setToast(peer.p.name+" JOINED  ("+std::to_string(peers.size()+1)+"/8)",1.5f);
                it=peers.find(id);
            }
            if(it!=peers.end()) { NetPacket welcome{};welcome.magic=NET_MAGIC;welcome.type=PK_WELCOME;welcome.id=it->first;sendPacket(welcome,&from); }
        } else if(p.type==PK_INPUT) {
            auto it=peers.find(p.id);if(it!=peers.end()&&sameAddress(it->second.addr,from)) {
                Player& q=it->second.p;
                Vector3 wanted=v3(clampf(p.x,-ARENA_LIMIT,ARENA_LIMIT),0,clampf(p.z,-ARENA_LIMIT,ARENA_LIMIT));
                Vector3 delta=Vector3Subtract(wanted,q.pos);float distance=len2(delta);
                if(distance>2.6f) wanted=Vector3Add(q.pos,Vector3Scale(norm2(delta),2.6f));
                q.pos.x=wanted.x;q.pos.z=wanted.z;q.yaw=p.yaw;q.pitch=clampf(p.pitch,-1.42f,1.42f);
                bool nextGuard=(p.value!=0);if(nextGuard&&!q.guarding)q.parryTimer=.25f;q.guarding=nextGuard;it->second.lastSeen=elapsed;
            }
        } else if(p.type==PK_ATTACK) {
            auto it=peers.find(p.id);
            if(it!=peers.end()&&sameAddress(it->second.addr,from)) {
                float minGap=(p.value==11?.34f:p.value==10?.14f:p.value==12?1.0f:p.value==13?1.0f:WEAPONS[std::max(0,std::min(2,p.value))].rate*.8f);
                if(elapsed-it->second.lastAttack>=minGap) {it->second.lastAttack=elapsed;processRemoteAttack(p);}
            }
        }
        else if(p.type==PK_BYE) {auto it=peers.find(p.id);if(it!=peers.end()&&sameAddress(it->second.addr,from))peers.erase(it);}
    } else {
        if(p.type==PK_WELCOME){localId=(int)p.id;local.id=localId;gotWelcome=true;lastSnapshot=elapsed;setToast("CONNECTED TO HOST",1.4f);}
        else if(p.type==PK_SNAPSHOT) {
            lastSnapshot=elapsed;
            for(int i=0;i<p.count&&i<MAX_PLAYERS;i++) {
                const WirePlayer& w=p.players[i];
                if((int)w.id==localId){local.hp=w.hp;local.score=w.score;local.kills=w.kills;local.team=w.team;local.alive=(w.flags&1)!=0;continue;}
                auto it=std::find_if(remotePlayers.begin(),remotePlayers.end(),[&](const Player& q){return q.id==(int)w.id;});
                if(it==remotePlayers.end()){Player q;q.id=(int)w.id;q.remote=true;q.name=w.name;q.pos=v3(w.x,0,w.z);remotePlayers.push_back(q);it=remotePlayers.end()-1;}
                it->pos.x=w.x;it->pos.z=w.z;it->yaw=w.yaw;it->pitch=w.pitch;it->hp=w.hp;it->score=w.score;it->kills=w.kills;it->team=w.team;it->alive=(w.flags&1)!=0;it->boss=(w.flags&2)!=0;
            }
            remotePlayers.erase(std::remove_if(remotePlayers.begin(),remotePlayers.end(),[&](const Player& q){for(int i=0;i<p.count&&i<MAX_PLAYERS;i++)if((int)p.players[i].id==q.id)return false;return true;}),remotePlayers.end());
        }
    }
}
void Game::receivePackets() {
    if(sock==BAD_SOCKET)return;
    for(int n=0;n<64;n++) {
        NetPacket p{};sockaddr_in from{};
#ifdef _WIN32
        int fromLen=sizeof(from);
#else
        socklen_t fromLen=sizeof(from);
#endif
        int got=(int)recvfrom(sock,(char*)&p,sizeof(p),0,(sockaddr*)&from,&fromLen);
        if(got<(int)(sizeof(std::uint32_t)+2))break;
        handlePacket(p,from);
    }
}
void Game::updateNetwork(float dt) {
    if(!networkActive || sock==BAD_SOCKET)return;
    receivePackets();
    lastNetworkSend+=dt;
    if(host) {
        if(lastNetworkSend>=.08f){lastNetworkSend=0;for(auto& kv:peers)sendSnapshot(kv.second.addr);}
    } else {
        if(gotWelcome && elapsed-lastSnapshot>12.0f) {setToast("HOST CONNECTION LOST",3);state=State::Paused;captureMouse(false);return;}
        if(!gotWelcome && elapsed-lastHello>.8f){lastHello=elapsed;NetPacket p{};p.magic=NET_MAGIC;p.type=PK_HELLO;std::strncpy(p.name,playerName.c_str(),15);sendPacket(p,&serverAddr);}
        if(gotWelcome && lastNetworkSend>=.06f){lastNetworkSend=0;NetPacket p{};p.magic=NET_MAGIC;p.type=PK_INPUT;p.id=localId;p.x=local.pos.x;p.z=local.pos.z;p.yaw=yaw;p.pitch=pitch;p.value=local.guarding?1:0;sendPacket(p,&serverAddr);}
    }
    if(host) {
        for(auto it=peers.begin();it!=peers.end();) {
            if(elapsed-it->second.lastSeen>20.0f){it=peers.erase(it);}else ++it;
        }
    }
}

void Game::run() {
    while(!WindowShouldClose()) {
        float dt=std::min(GetFrameTime(),.05f);
        if(state==State::Playing && !IsKeyDown(KEY_LEFT_CONTROL))update(dt);
        else if(state==State::Title||state==State::JoinIP||state==State::Paused||state==State::Result)update(dt);
        render();
    }
    captureMouse(false);stopNetwork();saveProfile();
    if(customFont)UnloadFont(font);
    CloseAudioDevice();CloseWindow();
}

} // namespace neon

int main() {
    neon::Game game;
    if(!game.init()) return 1;
    game.run();
    return 0;
}
