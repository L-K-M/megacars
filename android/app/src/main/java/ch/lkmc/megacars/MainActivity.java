package ch.lkmc.megacars;

import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyCharacterMap;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.WebView;
import android.graphics.Color;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/**
 * The game in a WebView. Three things on top of Capacitor's defaults:
 *
 * - Immersive fullscreen: the system bars stay hidden (a swipe shows them
 *   briefly), and the screen is kept on while the game runs.
 * - Gamepad and joystick input reaches the WebView, where the game's Gamepad
 *   API reads it — and it is consumed here, so it never falls through to the
 *   system: Android would turn an unhandled BUTTON_B into BACK and close
 *   the app.
 * - The phone's own Back gesture or button dispatches an Escape keypress to
 *   the page (pause, back out of menus — the same as Esc on a keyboard),
 *   through an OnBackPressedCallback so predictive back is covered too.
 *   Leaving the app is up to the OS (home, task switcher), never the game.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Racing with the screen turning off would be a bit abrupt.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Black behind the page, also where the WebView leaves room for a display cutout.
        getWindow().getDecorView().setBackgroundColor(Color.BLACK);
        WebView webView = gameView();
        if (webView != null) {
            webView.setBackgroundColor(Color.BLACK);
        }
        hideSystemBars();
        // Back (button or gesture) acts like Escape in the game. Registered with the
        // OnBackPressedDispatcher so it also works with predictive back (Android 13+,
        // default from target SDK 36), where onBackPressed() is no longer called.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                sendEscape();
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Immersive mode re-arms itself whenever the window regains focus
        // (the bars were swiped in, another app came up, ...).
        if (hasFocus) {
            hideSystemBars();
        }
    }

    /** System bars off; a swipe shows them only briefly. */
    private void hideSystemBars() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    /**
     * Whether input comes from a game controller (gamepad buttons, sticks,
     * hat D-pad). Source constants share class bits (SOURCE_KEYBOARD,
     * SOURCE_DPAD and SOURCE_GAMEPAD all include SOURCE_CLASS_BUTTON), so
     * each one is compared in full; a keyboard or a TV remote is not a
     * controller and keeps Android's normal key handling.
     */
    private static boolean fromGameInput(int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private WebView gameView() {
        return bridge == null ? null : bridge.getWebView();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        // System keys (volume, Home, Back, media keys) keep their usual meaning,
        // even when a controller sends them.
        if (fromGameInput(event.getSource()) && !event.isSystem()) {
            WebView webView = gameView();
            if (webView != null) {
                // Straight to the game, and handled: no BACK, no app exit.
                // (Android maps an unhandled BUTTON_B to the Back key.)
                webView.dispatchKeyEvent(event);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public boolean onGenericMotionEvent(MotionEvent event) {
        if (fromGameInput(event.getSource())) {
            WebView webView = gameView();
            if (webView != null && webView.dispatchGenericMotionEvent(event)) {
                return true;
            }
        }
        return super.onGenericMotionEvent(event);
    }

    /** Linux input scan code of the Esc key (KEY_ESC in input-event-codes.h). */
    private static final int SCAN_CODE_ESC = 1;

    /**
     * Escape keydown + keyup to the page (pause, back out of menus). The game
     * reads KeyboardEvent.code, which Chromium takes from the scan code, so
     * the events carry Esc's scan code: without it the page sees code "".
     */
    private void sendEscape() {
        WebView webView = gameView();
        if (webView == null) {
            return;
        }
        long now = SystemClock.uptimeMillis();
        webView.dispatchKeyEvent(escapeKey(now, KeyEvent.ACTION_DOWN));
        webView.dispatchKeyEvent(escapeKey(now, KeyEvent.ACTION_UP));
    }

    private static KeyEvent escapeKey(long time, int action) {
        return new KeyEvent(time, time, action, KeyEvent.KEYCODE_ESCAPE, 0, 0,
                KeyCharacterMap.VIRTUAL_KEYBOARD, SCAN_CODE_ESC, 0, InputDevice.SOURCE_KEYBOARD);
    }
}
