import mindustry.content.*;
import mindustry.core.*;
import mindustry.game.*;
import mindustry.world.*;
import mindustry.world.blocks.environment.*;
import org.junit.jupiter.api.*;

import static mindustry.Vars.*;
import static org.junit.jupiter.api.Assertions.*;

/** 多层地图骨架：扩展、坐标映射、地下内容生成。 */
public class LayerTests{

    @BeforeAll
    static void init(){
        ApplicationTests.launchApplication();
    }

    @BeforeEach
    void resetPref(){
        Layers.setMultilayerPref(false);
    }

    @Test
    void expandsToTwoLayers(){
        world.loadMap(ApplicationTests.testMap);
        int oldWidth = world.width(), height = world.height();

        state.rules.multiLayer = true;
        world.expandLayers();

        assertEquals(oldWidth * 2, world.width(), "世界宽度应翻倍");
        assertEquals(height, world.height(), "高度不变");
        assertEquals(oldWidth, Layers.width(), "单层宽度应为原宽度");
        assertTrue(Layers.enabled(), "多层应已启用");
    }

    @Test
    void undergroundHasCoreAndShafts(){
        world.loadMap(ApplicationTests.testMap);
        int oldWidth = world.width();

        state.rules.multiLayer = true;
        world.expandLayers();

        boolean core = false, surfaceShaft = false, undergroundShaft = false;

        for(Tile tile : world.tiles){
            if(tile == null) continue;

            if(tile.block() == Blocks.coreShard && Layers.of(tile.x) == Layers.underground){
                core = true;
            }
            if(tile.block() == Blocks.layerShaft){
                if(Layers.of(tile.x) == Layers.surface) surfaceShaft = true;
                if(Layers.of(tile.x) == Layers.underground) undergroundShaft = true;
            }
        }

        if(!core){
            Tile t = world.tile(oldWidth + oldWidth / 2, world.height() / 2);
            System.out.println("[DBG] center=" + (t == null ? "null" : ("block=" + t.block().name + " floor=" + t.floor().name + " team=" + state.rules.defaultTeam)));
            if(t != null){
                try{
                    t.setBlock(Blocks.coreShard, state.rules.defaultTeam);
                    System.out.println("[DBG] retry -> " + t.block().name + " build=" + t.build + " gen=" + world.isGenerating());
                }catch(Throwable e){
                    e.printStackTrace();
                }
            }
        }

        assertTrue(core, "地下层应有起步核心，中心格=" 
            + (world.tile(oldWidth + oldWidth / 2, world.height() / 2) == null ? "null" 
            : world.tile(oldWidth + oldWidth / 2, world.height() / 2).block().name));
        assertTrue(surfaceShaft, "地表应有竖井");
        assertTrue(undergroundShaft, "地下应有竖井");
    }

    @Test
    void surfaceTilesPreserved(){
        world.loadMap(ApplicationTests.testMap);
        int oldWidth = world.width();

        Tile sample = world.tiles.get(4, 4);
        Block before = sample.block();
        Floor floorBefore = sample.floor();

        state.rules.multiLayer = true;
        world.expandLayers();

        Tile after = world.tiles.get(4, 4);
        assertSame(sample, after, "左半应复用原 Tile 对象");
        assertSame(before, after.block(), "地表方块不应改变");
        assertSame(floorBefore, after.floor(), "地表地板不应改变");
        assertEquals(oldWidth * 2, world.width());
    }

    @Test
    void layerMappingIsSymmetric(){
        world.loadMap(ApplicationTests.testMap);
        int oldWidth = world.width();

        state.rules.multiLayer = true;
        world.expandLayers();

        for(int x = 0; x < oldWidth; x += 7){
            int worldX = Layers.toWorldX(x, Layers.underground);
            assertEquals(x, Layers.toLocalX(worldX, Layers.underground));
            assertEquals(Layers.underground, Layers.of(worldX));
            assertEquals(Layers.surface, Layers.of(x));
        }
    }

    /** 规则开启时，地图加载应自动扩成双层，不需要手动调用 expandLayers。 */
    @Test
    void ruleTriggersExpansionOnLoad(){
        Layers.setMultilayerPref(true);
        world.loadMap(ApplicationTests.testMap);

        assertTrue(world.layersExpanded(), "加载时应自动扩展为双层");
        assertTrue(Layers.enabled(), "Layers 应视为启用");
        assertEquals(world.width() / 2, Layers.width());
    }

    /** 规则关闭时保持原版单层行为。 */
    @Test
    void disabledRuleKeepsSingleLayer(){
        Layers.setMultilayerPref(false);
        state.rules.multiLayer = false;
        world.loadMap(ApplicationTests.testMap);
        int width = world.width();

        assertFalse(world.layersExpanded(), "不应扩展");
        assertFalse(Layers.enabled(), "Layers 应视为关闭");
        assertEquals(width, Layers.width(), "单层宽度即整图宽度");
        assertEquals(Layers.surface, Layers.of(width - 1), "所有坐标都归地表层");
    }
}
