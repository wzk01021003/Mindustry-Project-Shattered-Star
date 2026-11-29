package mindustry.audio;

import arc.*;
import arc.audio.*;
import arc.util.*;

/**
 * Original (v6, build 126) soundtrack, shipped next to the modern one.
 *
 * <p>Files live in {@code music-legacy/} instead of {@code music/} on purpose: the annotation
 * processor scans {@code core/assets/music} and generates {@link Musics} from it, so keeping the
 * old tracks in a separate folder lets both sets exist at once and be swapped at runtime.
 */
public class LegacyMusics{
    private static final String[] names = {
        "boss1", "boss2", "editor", "game1", "game2", "game3", "game4", "game5", "game6", "game7", "game8", "game9", "land", "launch", "menu"
    };

    public static Music boss1 = new Music();
    public static Music boss2 = new Music();
    public static Music editor = new Music();
    public static Music game1 = new Music();
    public static Music game2 = new Music();
    public static Music game3 = new Music();
    public static Music game4 = new Music();
    public static Music game5 = new Music();
    public static Music game6 = new Music();
    public static Music game7 = new Music();
    public static Music game8 = new Music();
    public static Music game9 = new Music();
    public static Music land = new Music();
    public static Music launch = new Music();
    public static Music menu = new Music();

    private static boolean checked, available;

    /** Whether every legacy track is actually present. Checked once; a partial set falls back to the modern soundtrack. */
    public static boolean available(){
        if(checked) return available;
        checked = true;

        for(String name : names){
            if(!Core.files.internal("music-legacy/" + name + ".mp3").exists()){
                available = false;
                return false;
            }
        }

        available = true;
        return true;
    }

    public static void load(){
        if(!available()){
            Log.warn("[SS] 旧版音乐文件不完整，已跳过加载，将使用新版音乐");
            return;
        }

        Core.assets.load("music-legacy/boss1.mp3", Music.class).loaded = a -> boss1 = (Music)a;
        Core.assets.load("music-legacy/boss2.mp3", Music.class).loaded = a -> boss2 = (Music)a;
        Core.assets.load("music-legacy/editor.mp3", Music.class).loaded = a -> editor = (Music)a;
        Core.assets.load("music-legacy/game1.mp3", Music.class).loaded = a -> game1 = (Music)a;
        Core.assets.load("music-legacy/game2.mp3", Music.class).loaded = a -> game2 = (Music)a;
        Core.assets.load("music-legacy/game3.mp3", Music.class).loaded = a -> game3 = (Music)a;
        Core.assets.load("music-legacy/game4.mp3", Music.class).loaded = a -> game4 = (Music)a;
        Core.assets.load("music-legacy/game5.mp3", Music.class).loaded = a -> game5 = (Music)a;
        Core.assets.load("music-legacy/game6.mp3", Music.class).loaded = a -> game6 = (Music)a;
        Core.assets.load("music-legacy/game7.mp3", Music.class).loaded = a -> game7 = (Music)a;
        Core.assets.load("music-legacy/game8.mp3", Music.class).loaded = a -> game8 = (Music)a;
        Core.assets.load("music-legacy/game9.mp3", Music.class).loaded = a -> game9 = (Music)a;
        Core.assets.load("music-legacy/land.mp3", Music.class).loaded = a -> land = (Music)a;
        Core.assets.load("music-legacy/launch.mp3", Music.class).loaded = a -> launch = (Music)a;
        Core.assets.load("music-legacy/menu.mp3", Music.class).loaded = a -> menu = (Music)a;
    }
}
