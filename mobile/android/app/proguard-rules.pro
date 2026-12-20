# Add project specific ProGuard rules here.
# Keep Capacitor 7 bridge, plugins, and WebView JS interfaces intact under R8 release shrinking.

-keep class dev.alpinesync.** { *; }
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep class org.apache.cordova.** { *; }

-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.Permission <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

-dontwarn com.getcapacitor.**
-dontwarn com.capacitorjs.**
-dontwarn org.apache.cordova.**
