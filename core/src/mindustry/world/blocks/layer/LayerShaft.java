package mindustry.world.blocks.layer;

import arc.*;
import mindustry.*;
import mindustry.content.*;
import mindustry.core.*;
import mindustry.entities.*;
import mindustry.gen.*;
import mindustry.world.*;
import mindustry.world.meta.*;

import static mindustry.Vars.*;

/**
 * 层间竖井：己方单位站上去会被送到另一层的对应位置。
 *
 * <p>传送后两侧竖井同时进入冷却，避免在两个竖井之间来回弹跳。
 * 目标点若是实心，会螺旋搜索最近的可站立格。</p>
 */
public class LayerShaft extends Block{
    /** 传送后两侧竖井的冷却时间（tick）。 */
    public float cooldown = 180f;

    public LayerShaft(String name){
        super(name);
        update = true;
        solid = false;
        underBullets = true;
        health = 220;
        size = 1;
        group = BlockGroup.transportation;
        priority = -1f;
        //多层功能默认关闭：不进建造菜单，不影响原版界面
        buildVisibility = BuildVisibility.hidden;
    }

    @Override
    public void load(){
        super.load();
        //临时贴图，等正式美术资源
        region = Core.atlas.find("illuminator");
        fullIcon = region;
    }

    public class LayerShaftBuild extends Building{
        float timer;

        @Override
        public void updateTile(){
            if(timer > 0f){
                timer -= delta();
                return;
            }
            if(net.client() || !Layers.enabled() || Layers.of(tile.x) != Layers.active) return;

            Units.nearby(team, x, y, tilesize, unit -> {
                if(timer > 0f || !unit.within(x, y, tilesize * 0.8f)) return;
                teleport(unit);
            });
        }

        void teleport(Unit unit){
            int layer = Layers.of(tile.x);
            int target = layer == Layers.surface ? Layers.underground : Layers.surface;
            int tx = Layers.toWorldX(Layers.toLocalX(tile.x), target);
            int ty = tile.y;

            int[] spot = findSpot(tx, ty);
            if(spot == null) return;

            Fx.teleport.at(unit.x, unit.y);
            unit.set(spot[0] * tilesize + tilesize / 2f, spot[1] * tilesize + tilesize / 2f);
            Fx.teleport.at(unit.x, unit.y);

            timer = cooldown;

            Tile targetTile = world.tile(spot[0], spot[1]);
            if(targetTile != null && targetTile.build instanceof LayerShaftBuild other){
                other.timer = cooldown;
            }
        }

        int[] findSpot(int cx, int cy){
            if(world.passable(cx, cy)) return new int[]{cx, cy};

            for(int r = 1; r <= 12; r++){
                for(int dx = -r; dx <= r; dx++){
                    for(int dy = -r; dy <= r; dy++){
                        if(Math.abs(dx) != r && Math.abs(dy) != r) continue;

                        int x = cx + dx, y = cy + dy;
                        if(world.passable(x, y)) return new int[]{x, y};
                    }
                }
            }
            return null;
        }
    }
}
