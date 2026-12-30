# ProGuard / R8 rules for Knowledge Arena (Đấu Trường Tri Thức) Release AAB/APK

# Preserve Capacitor Bridge, Plugins, and WebView JavaScript interfaces
-keep class com.getcapacitor.** { *; }
-keep class com.knowfight.arena2d.MainActivity { *; }
-keep class com.knowfight.arena2d.MainActivity$KnowFightNativeBridge { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve JavaScript annotations and readable stack traces for Play Console
-keepattributes JavascriptInterface,SourceFile,LineNumberTable,*Annotation*
-renamesourcefileattribute SourceFile

# Avoid warnings for optional Cordova/Capacitor reflective classes
-dontwarn org.apache.cordova.**
-dontwarn com.getcapacitor.**
