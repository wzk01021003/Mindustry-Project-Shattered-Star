package mindustry.ui.dialogs;

import arc.*;
import arc.func.*;
import arc.graphics.*;
import arc.scene.ui.*;
import arc.scene.ui.layout.*;
import mindustry.*;
import mindustry.ai.*;
import mindustry.core.Layers;
import mindustry.game.*;
import mindustry.gen.*;
import mindustry.type.*;
import mindustry.ui.*;

public class CampaignRulesDialog extends BaseDialog{
    Planet planet;
    Table current;

    public CampaignRulesDialog(){
        super("@campaign.difficulty");

        addCloseButton();

        hidden(() -> {
            if(planet != null){
                planet.saveRules();

                if(Vars.state.isGame() && Vars.state.isCampaign() && Vars.state.getPlanet() == planet){
                    planet.campaignRules.apply(planet, Vars.state.rules);
                    Call.setRules(Vars.state.rules);
                }
            }
        });

        onResize(() -> {
            rebuild();
        });
    }

    void rebuild(){
        CampaignRules rules = planet.campaignRules;
        cont.clear();

        cont.top().pane(inner -> {
            inner.top().left().defaults().fillX().left().pad(5);
            current = inner;

            current.table(Tex.button, t -> {
                t.margin(10f);
                var group = new ButtonGroup<>();
                var style = Styles.flatTogglet;

                t.defaults().size(140f, 50f);

                for(Difficulty diff : Difficulty.all){
                    t.button(diff.localized(), style, () -> {
                        rules.difficulty = diff;
                    }).group(group).checked(b -> rules.difficulty == diff)
                    .tooltip(diff.info());

                    if(Core.graphics.isPortrait() && diff.ordinal() % 2 == 1){
                        t.row();
                    }
                }
            }).left().fill(false).expand(false, false).row();

            //偷袭小道：玩家侧的路径规划辅助，接替原来「敌方 AI 智能度」的位置
            current.table(Tex.button, t -> {
                t.margin(10f);
                t.add("@rules.stealthpath").left().padRight(16f).color(Color.lightGray);
                t.defaults().size(112f, 46f).padLeft(6f);

                TextButton button = new TextButton("", Styles.flatTogglet);
                Runnable refresh = () -> button.setText(Core.bundle.get(
                    Core.settings.getBool("sp-enabled", true) ? "rules.stealthpath.on" : "rules.stealthpath.off"));
                button.clicked(() -> {
                    Core.settings.put("sp-enabled", !Core.settings.getBool("sp-enabled", true));
                    refresh.run();
                });
                refresh.run();

                t.add(button).size(112f, 46f);
            }).left().fill(false).expand(false, false).tooltip("@rules.stealthpath.info").row();

            if(planet.allowSectorInvasion){
                check("@rules.invasions", b -> rules.sectorInvasion = b, () -> rules.sectorInvasion);
            }

            check("@rules.multilayer", b -> {
                rules.multiLayer = b;
                Layers.setMultilayerPref(b);
            }, () -> rules.multiLayer || Layers.multilayerPref());
            check("@rules.freezelayers", b -> rules.freezeInactiveLayers = b, () -> rules.freezeInactiveLayers, () -> rules.multiLayer);
            check("@rules.fog", b -> rules.fog = b, () -> rules.fog);
            check("@rules.hidespawns", b -> rules.hideSpawns = b, () -> rules.hideSpawns);
            check("@rules.randomwaveai", b -> rules.randomWaveAI = b, () -> rules.randomWaveAI);
            check("@rules.pauseDisabled", b -> rules.pauseDisabled = b, () -> rules.pauseDisabled);

            if(planet.showRtsAIRule){
                check("@rules.rtsai.campaign", b -> rules.rtsAI = b, () -> rules.rtsAI);
            }

            if(!planet.clearSectorOnLose){
                check("@rules.clearsectoronloss", b -> rules.clearSectorOnLose = b, () -> rules.clearSectorOnLose);
            }
        }).growY();
    }

    public void show(Planet planet){
        this.planet = planet;

        rebuild();
        show();
    }

    void check(String text, Boolc cons, Boolp prov){
        check(text, cons, prov, () -> true);
    }

    void check(String text, Boolc cons, Boolp prov, Boolp condition){
        String infoText = text.substring(1) + ".info";
        var cell = current.check(text, cons).checked(prov.get()).update(a -> a.setDisabled(!condition.get()));
        if(Core.bundle.has(infoText)){
            cell.tooltip(text + ".info");
        }
        cell.get().left();
        current.row();
    }

}
