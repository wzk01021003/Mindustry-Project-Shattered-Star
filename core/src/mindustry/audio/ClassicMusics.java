package mindustry.audio;

import arc.*;
import arc.audio.*;
import arc.util.*;

/**
 * Mindustry Classic (pre-2019) soundtrack: six chiptune tracks by ADropADay, shipped with the game
 * up to v4.0 as {@code 1.mp3} .. {@code 6.mp3} and dropped when Anuke started composing his own music.
 *
 * <p>Kept in {@code music-classic/} for the same reason as {@link LegacyMusics}: the annotation
 * processor owns {@code music/} and generates {@link Musics} from it.
 */
public class ClassicMusics{
    private static final String[] names = {
        "wejuststarted", "hottub", "fairydust", "whiletrue", "shortestpath", "asfarasitgets"
    };

    /** "We Just Started" — original track 1 */
    public static Music wejuststarted = new Music();
    /** "Hot Tub" — original track 2 */
    public static Music hottub = new Music();
    /** "Fairy Dust" — original track 3 */
    public static Music fairydust = new Music();
    /** "While(true)" — original track 4 */
    public static Music whiletrue = new Music();
    /** "The Shortest Path" — original track 5 */
    public static Music shortestpath = new Music();
    /** "As Far As It Gets" — original track 6 */
    public static Music asfarasitgets = new Music();

    private static boolean checked, available;

    /** Whether all six classic tracks are present. Checked once; a partial set falls back to the modern soundtrack. */
    public static boolean available(){
        if(checked) return available;
        checked = true;

        for(String name : names){
            if(!Core.files.internal("music-classic/" + name + ".mp3").exists()){
                available = false;
                return false;
            }
        }

        available = true;
        return true;
    }

    public static void load(){
        if(!available()){
            Log.warn("[SS] 经典版音乐文件不完整，已跳过加载");
            return;
        }

        Core.assets.load("music-classic/wejuststarted.mp3", Music.class).loaded = a -> wejuststarted = (Music)a;
        Core.assets.load("music-classic/hottub.mp3", Music.class).loaded = a -> hottub = (Music)a;
        Core.assets.load("music-classic/fairydust.mp3", Music.class).loaded = a -> fairydust = (Music)a;
        Core.assets.load("music-classic/whiletrue.mp3", Music.class).loaded = a -> whiletrue = (Music)a;
        Core.assets.load("music-classic/shortestpath.mp3", Music.class).loaded = a -> shortestpath = (Music)a;
        Core.assets.load("music-classic/asfarasitgets.mp3", Music.class).loaded = a -> asfarasitgets = (Music)a;
    }
}
