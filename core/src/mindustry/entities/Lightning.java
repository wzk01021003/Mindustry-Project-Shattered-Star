package mindustry.entities;

import arc.graphics.*;
import arc.math.*;
import arc.math.geom.*;
import arc.struct.*;
import arc.util.*;
import mindustry.content.*;
import mindustry.core.*;
import mindustry.entities.bullet.*;
import mindustry.game.*;
import mindustry.gen.*;
import mindustry.world.*;

import static mindustry.Vars.*;

public class Lightning{
    private static final Rand random = new Rand();
    private static final Rect rect = new Rect();
    private static final Seq<Unit> entities = new Seq<>();
    private static final IntSet hit = new IntSet();
    private static final int maxChain = 8;
    private static final float hitRange = 30f;
    private static boolean bhit = false;
    private static int lastSeed = 0;

    /** Create a lighting branch at a location. Use Team.derelict to damage everyone. */
    public static void create(BulletType bulletCreated, Team team, Color color, float damage, float x, float y, float targetAngle, int length){
        createLightningInternal(null, bulletCreated, lastSeed++, team, color, damage, x, y, targetAngle, length, 20f, true, 3f);
    }

    /** Create a lighting branch at a location. Use Team.derelict to damage everyone. */
    public static void create(Team team, Color color, float damage, float x, float y, float targetAngle, int length){
        createLightningInternal(null, Bullets.damageLightning, lastSeed++, team, color, damage, x, y, targetAngle, length, 20f, true, 3f);
    }

    /** Create a lighting branch at a location. Uses bullet parameters. */
    public static void create(Bullet bullet, Color color, float damage, float x, float y, float targetAngle, int length){
        create(bullet, color, damage, x, y, targetAngle, length, 20f, true);
    }

    /** Create a lightning branch with controllable wander and enemy-seeking, used by straight-moving bolts. */
    public static void create(Bullet bullet, Color color, float damage, float x, float y, float targetAngle, int length, float spread, boolean seek){
        create(bullet, color, damage, x, y, targetAngle, length, spread, seek, 3f);
    }

    /** Like above, with a perpendicular zig-zag amplitude; the beam endpoint stays pinned to the axis. */
    public static void create(Bullet bullet, Color color, float damage, float x, float y, float targetAngle, int length, float spread, boolean seek, float wiggle){
        createLightningInternal(bullet, bullet == null || bullet.type.lightningType == null ? Bullets.damageLightning : bullet.type.lightningType, lastSeed++, bullet.team, color, damage, x, y, targetAngle, length, spread, seek, wiggle);
    }

    private static void createLightningInternal(@Nullable Bullet hitter, BulletType hitCreate, int seed, Team team, Color color, float damage, float x, float y, float rotation, int length, float spread, boolean seek, float wiggle){
        random.setSeed(seed);
        hit.clear();

        Seq<Vec2> lines = new Seq<>();
        bhit = false;
        float endX = x, endY = y;

        for(int i = 0; i < length / 2; i++){
            hitCreate.create(hitter == null ? null : hitter.owner, team, x, y,
                rotation, damage * (hitter == null ? 1f : hitter.damageMultiplier()), 1f, 1f, null);
            endX = x;
            endY = y;
            if(!seek){
                //straight beam: wobble perpendicular to the axis so the bolt zig-zags but never drifts off course
                float perp = rotation + 90f;
                float off = Mathf.range(wiggle);
                lines.add(new Vec2(x + Angles.trnsx(perp, off), y + Angles.trnsy(perp, off)));
            }else{
                lines.add(new Vec2(x + Mathf.range(3f), y + Mathf.range(3f)));
            }

            if(lines.size > 1){
                bhit = false;
                Vec2 from = lines.get(lines.size - 2);
                Vec2 to = lines.get(lines.size - 1);
                World.raycastEach(World.toTile(from.getX()), World.toTile(from.getY()), World.toTile(to.getX()), World.toTile(to.getY()), (wx, wy) -> {

                    Tile tile = world.tile(wx, wy);
                    if(tile != null && (tile.build != null && tile.build.isInsulated()) && tile.team() != team){
                        bhit = true;
                        //snap it instead of removing
                        lines.get(lines.size - 1).set(wx * tilesize, wy * tilesize);
                        return true;
                    }
                    return false;
                });
                if(bhit) break;
            }

            if(seek){
                rect.setSize(hitRange).setCenter(x, y);
                entities.clear();
                if(hit.size < maxChain){
                    Units.nearbyEnemies(team, rect, u -> {
                        if(!hit.contains(u.id()) && (hitter == null || u.checkTarget(hitter.type.collidesAir, hitter.type.collidesGround))){
                            entities.add(u);
                        }
                    });
                }
            }

            if(hitter != null && hitter.type.pierceCap > 0 && hit.size >= hitter.type.pierceCap){
                break;
            }

            Unit furthest = seek ? Geometry.findFurthest(x, y, entities) : null;

            if(furthest != null && furthest.within(x, y, hitRange * 2f)){
                hit.add(furthest.id());
                x = furthest.x();
                y = furthest.y();
            }else{
                rotation += random.range(spread);
                x += Angles.trnsx(rotation, hitRange / 2f);
                y += Angles.trnsy(rotation, hitRange / 2f);
            }
        }

        if(!seek && lines.size > 0){
            //pin the final visual point to the beam axis so the impact point never drifts
            lines.set(lines.size - 1, new Vec2(endX, endY));
        }

        Fx.lightning.at(x, y, rotation, color, lines);
    }
}