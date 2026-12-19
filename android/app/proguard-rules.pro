# AIinALL Android ProGuard / R8 Keep Rules (Capacitor 7 compatible)
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Preserve Capacitor bridge and plugin annotations/classes
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve MainActivity entry point
-keep class ai.aiinall.app.MainActivity { *; }
