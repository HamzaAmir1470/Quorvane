package com.quorvane.app;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Opens Quorvane at the saved address. On first launch, or from the "Change server" shortcut, it asks for the address
 * of your Quorvane site, for example https://app.your-domain.com. A build made with SITE_URL skips the question.
 */
public class StartActivity extends Activity {
    static final String PREFS = "quorvane", KEY = "url";

    static String savedUrl(android.content.Context a) {
        String u = a.getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY, "");
        return u.isEmpty() ? BuildConfig.SITE_URL : u;
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Object e = getIntent().getExtras() == null ? null : getIntent().getExtras().get("edit");
        boolean edit = e != null && "true".equals(String.valueOf(e));   // the shortcut sends "true" as text
        if (!edit && !savedUrl(this).isEmpty()) { open(); return; }
        showForm();
    }

    private TwaLauncher launcher;
    private boolean opened;

    private void open() {
        setContentView(new android.view.View(this));
        launcher = new TwaLauncher(this, Uri.parse(savedUrl(this)));
        launcher.launch();
        opened = true;
    }

    // Coming back here means the person left Quorvane with Back, so close the app too.
    @Override protected void onRestart() { super.onRestart(); if (opened) finish(); }
    @Override protected void onDestroy() { if (launcher != null) launcher.destroy(); super.onDestroy(); }

    private int dp(int v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    private void showForm() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setBackgroundColor(Color.parseColor("#06080F"));

        TextView title = new TextView(this);
        title.setText("Connect to Quorvane");
        title.setTextColor(Color.WHITE);
        title.setTextSize(24);
        box.addView(title);

        TextView hint = new TextView(this);
        hint.setText("Enter the address of your Quorvane site. You can change it later by holding the app icon and choosing Change server.");
        hint.setTextColor(Color.parseColor("#9AA3B5"));
        hint.setTextSize(15);
        hint.setPadding(0, dp(8), 0, dp(20));
        box.addView(hint);

        final EditText url = new EditText(this);
        url.setSingleLine(true);
        url.setHint("https://app.your-domain.com");
        url.setText(savedUrl(this));
        url.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        url.setImeOptions(EditorInfo.IME_ACTION_GO);
        url.setTextColor(Color.WHITE);
        url.setHintTextColor(Color.parseColor("#5B6477"));
        box.addView(url);

        final TextView error = new TextView(this);
        error.setTextColor(Color.parseColor("#FF6B81"));
        error.setPadding(0, dp(8), 0, dp(8));
        box.addView(error);

        Button go = new Button(this);
        go.setText("Open Quorvane");
        go.setAllCaps(false);
        go.setTextColor(Color.WHITE);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] { Color.parseColor("#8170FF"), Color.parseColor("#2DD4ED") });
        bg.setCornerRadius(dp(24));
        go.setBackground(bg);
        box.addView(go, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(52)));

        final Runnable save = new Runnable() { public void run() {
            String u = url.getText().toString().trim().replaceAll("/+$", "");
            if (!u.matches("(?i)^https?://.+")) u = "https://" + u;
            Uri p = Uri.parse(u);
            if (p.getHost() == null || !p.getHost().contains(".") && !"localhost".equals(p.getHost())) { error.setText("That does not look like a web address."); return; }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY, u).apply();
            open();
        } };
        go.setOnClickListener(new android.view.View.OnClickListener() { public void onClick(android.view.View v) { save.run(); } });
        url.setOnEditorActionListener(new TextView.OnEditorActionListener() { public boolean onEditorAction(TextView v, int id, android.view.KeyEvent e) { save.run(); return true; } });
        setContentView(box);
    }
}
