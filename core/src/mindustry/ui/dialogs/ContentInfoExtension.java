package mindustry.ui.dialogs;

import arc.scene.ui.layout.*;
import mindustry.ctype.*;

/**
 * 内容信息面板（{@link ContentInfoDialog}）的扩展点。
 *
 * <p>扩展在每次显示时被调用，可以把自己的内容追加到面板底部。
 * 与直接替换 {@code Vars.ui.content} 相比，这种方式不会和其它
 * 改信息面板的模组互相覆盖：只要对方仍然使用/继承原版对话框，
 * 两边的扩展都会显示。
 */
public interface ContentInfoExtension{
    void append(Table table, UnlockableContent content);
}
