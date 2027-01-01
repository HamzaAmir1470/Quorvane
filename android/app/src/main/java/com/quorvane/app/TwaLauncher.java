package com.quorvane.app;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;
import java.util.Arrays;
import java.util.List;

/**
 * Opens a site as a Trusted Web Activity: full screen inside the phone's Chrome, with Chrome's own sign-ins, so
 * "Sign in with Google" works (Google blocks it inside an app's WebView). It speaks the open Custom Tabs protocol
 * directly, so the app needs no extra libraries. When the site proves it owns the app (assetlinks.json), Chrome hides
 * the address bar. Without that, or without a Custom Tabs browser, the site still opens, with the address bar.
 */
final class TwaLauncher implements ServiceConnection {
    private static final String ACTION = "android.support.customtabs.action.CustomTabsService";
    private static final String SERVICE = "android.support.customtabs.ICustomTabsService";
    private static final String CALLBACK = "android.support.customtabs.ICustomTabsCallback";
    private static final List<String> PREFERRED = Arrays.asList("com.android.chrome", "com.chrome.beta", "com.chrome.dev",
            "com.chrome.canary", "com.microsoft.emmx", "com.sec.android.app.sbrowser", "com.brave.browser");
    static final int SURFACE = 0xFF06080F;

    private final Activity activity;
    private final Uri url;
    private String browser;
    private boolean bound, launched;

    /** Chrome talks back to the app through this. The app needs none of what it says, so every call is accepted. */
    private final Binder callback = new Binder() {
        { attachInterface(null, CALLBACK); }
        @Override protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) throws android.os.RemoteException {
            if (code == INTERFACE_TRANSACTION) return super.onTransact(code, data, reply, flags);
            if (reply != null) { reply.writeNoException(); reply.writeInt(0); }
            return true;
        }
    };

    TwaLauncher(Activity activity, Uri url) { this.activity = activity; this.url = url; }

    void launch() {
        browser = pickBrowser(activity.getPackageManager());
        if (browser != null) {
            bound = activity.bindService(new Intent(ACTION).setPackage(browser), this, Context.BIND_AUTO_CREATE);
            if (bound) {
                new Handler(Looper.getMainLooper()).postDelayed(new Runnable() { public void run() { if (!launched) open(false); } }, 4000);
                return;
            }
        }
        open(false);
    }

    void destroy() {
        if (bound) { try { activity.unbindService(this); } catch (RuntimeException ignored) { } bound = false; }
    }

    private static String pickBrowser(PackageManager pm) {
        List<ResolveInfo> found = pm.queryIntentServices(new Intent(ACTION), 0);
        String any = null;
        for (String p : PREFERRED) for (ResolveInfo r : found) if (p.equals(r.serviceInfo.packageName)) return p;
        for (ResolveInfo r : found) { any = r.serviceInfo.packageName; break; }
        return any;
    }

    @Override public void onServiceConnected(ComponentName name, IBinder service) {
        boolean session = false;
        Parcel data = Parcel.obtain(), reply = Parcel.obtain();
        try {
            data.writeInterfaceToken(SERVICE); data.writeLong(0);
            service.transact(IBinder.FIRST_CALL_TRANSACTION, data, reply, 0);          // warmup
            data.recycle(); reply.recycle(); data = Parcel.obtain(); reply = Parcel.obtain();
            data.writeInterfaceToken(SERVICE); data.writeStrongBinder(callback);
            service.transact(IBinder.FIRST_CALL_TRANSACTION + 1, data, reply, 0);      // newSession
            reply.readException();
            session = reply.readInt() != 0;
        } catch (Exception e) {
            session = false;
        } finally { data.recycle(); reply.recycle(); }
        if (!launched) open(session);
    }

    @Override public void onServiceDisconnected(ComponentName name) { }

    private void open(boolean session) {
        if (launched) return;
        launched = true;
        Intent i = new Intent(Intent.ACTION_VIEW, url);
        if (browser != null) {
            i.setPackage(browser);
            Bundle b = new Bundle();
            b.putBinder("android.support.customtabs.extra.SESSION", session ? callback : null);
            i.putExtras(b);
            i.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", SURFACE);
            i.putExtra("androidx.browser.customtabs.extra.NAVIGATION_BAR_COLOR", SURFACE);
            i.putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1);
            if (session) i.putExtra("android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY", true);
        }
        try { activity.startActivity(i); }
        catch (RuntimeException e) { activity.startActivity(new Intent(Intent.ACTION_VIEW, url)); }
    }
}
