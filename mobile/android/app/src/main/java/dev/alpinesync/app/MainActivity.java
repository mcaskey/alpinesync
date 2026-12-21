package dev.alpinesync.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private static final int AUDIO_PERMISSION_REQUEST_CODE = 4201;
    private PermissionRequest pendingAudioPermissionRequest = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        lockHighestRefreshRate();

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);
            webView.setLongClickable(false);
            webView.setHapticFeedbackEnabled(false);

            if (Build.VERSION.SDK_INT >= 26) {
                webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
            }

            WebSettings settings = webView.getSettings();
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setDomStorageEnabled(true);
            settings.setGeolocationEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setTextZoom(100);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

            if (Build.VERSION.SDK_INT >= 23) {
                settings.setOffscreenPreRaster(true);
            }

            webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    if (request != null && hasAudioCaptureResource(request) && isTrustedOrigin(request.getOrigin())) {
                        if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                                == PackageManager.PERMISSION_GRANTED) {
                            runOnUiThread(() -> request.grant(request.getResources()));
                        } else {
                            runOnUiThread(() -> {
                                if (pendingAudioPermissionRequest != null) {
                                    try {
                                        pendingAudioPermissionRequest.deny();
                                    } catch (Throwable ignored) {
                                    }
                                }
                                pendingAudioPermissionRequest = request;
                                ActivityCompat.requestPermissions(
                                        MainActivity.this,
                                        new String[] { Manifest.permission.RECORD_AUDIO },
                                        AUDIO_PERMISSION_REQUEST_CODE
                                );
                            });
                        }
                        return;
                    }
                    super.onPermissionRequest(request);
                }
            });
        }
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            @NonNull String[] permissions,
            @NonNull int[] grantResults
    ) {
        if (requestCode == AUDIO_PERMISSION_REQUEST_CODE && pendingAudioPermissionRequest != null) {
            final PermissionRequest pending = pendingAudioPermissionRequest;
            pendingAudioPermissionRequest = null;
            final boolean granted =
                    grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            runOnUiThread(() -> {
                try {
                    if (granted) {
                        pending.grant(pending.getResources());
                    } else {
                        pending.deny();
                    }
                } catch (Throwable ignored) {
                }
            });
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private static boolean hasAudioCaptureResource(PermissionRequest request) {
        String[] resources = request.getResources();
        if (resources == null) return false;
        for (String res : resources) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isTrustedOrigin(Uri origin) {
        if (origin == null) return false;
        String host = origin.getHost();
        if (host == null) return false;
        String normalized = host.toLowerCase();
        return "localhost".equals(normalized)
                || "127.0.0.1".equals(normalized)
                || "alpinesync.vercel.app".equals(normalized);
    }

    @SuppressWarnings("deprecation")
    private void lockHighestRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }

        Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? getDisplay()
                : getWindowManager().getDefaultDisplay();
        if (display == null) {
            return;
        }

        Display.Mode currentMode = display.getMode();
        Display.Mode[] supportedModes = display.getSupportedModes();
        if (currentMode == null || supportedModes == null) {
            return;
        }

        int targetWidth = currentMode.getPhysicalWidth();
        int targetHeight = currentMode.getPhysicalHeight();
        Display.Mode bestMode = currentMode;

        for (Display.Mode mode : supportedModes) {
            if (mode.getPhysicalWidth() == targetWidth
                    && mode.getPhysicalHeight() == targetHeight
                    && mode.getRefreshRate() > bestMode.getRefreshRate()) {
                bestMode = mode;
            }
        }

        if (bestMode.getRefreshRate() >= 90.0f) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            if (params.preferredDisplayModeId != bestMode.getModeId()) {
                params.preferredDisplayModeId = bestMode.getModeId();
                getWindow().setAttributes(params);
            }
        }
    }
}
