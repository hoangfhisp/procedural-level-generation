package com.example.adrnative_study.notification;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restores local AlarmManager re-engagement schedule after device reboot or app update.
 */
public class BootCompletedReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            if (NotificationRules.isPushEnabled(context)) {
                LocalReengageReceiver.scheduleOnAppBackground(context);
            }
        }
    }
}
