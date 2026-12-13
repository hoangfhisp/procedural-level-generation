package com.example.adrnative_study.notification;

import java.util.Calendar;

/**
 * Executable JVM self-test for NotificationRules time-window & quiet-hour calculations.
 * Run with: javac -cp <android.jar> ... && java -cp ... NotificationSelfTest
 */
public final class NotificationSelfTest {

    private static int passed = 0;
    private static int failed = 0;

    public static void main(String[] args) {
        testQuietHoursDetection();
        testAdjustForQuietHoursLateNight();
        testAdjustForQuietHoursEarlyMorning();
        testAdjustForQuietHoursDaytime();

        System.out.println("========================================");
        System.out.println("NotificationSelfTest: " + passed + " passed, " + failed + " failed.");
        if (failed > 0) {
            System.exit(1);
        }
    }

    private static void testQuietHoursDetection() {
        assertFalse("21:59 should not be quiet", NotificationRules.isInQuietHours(timeAt(2026, 12, 13, 21, 59)));
        assertTrue("22:00 should be quiet", NotificationRules.isInQuietHours(timeAt(2026, 12, 13, 22, 0)));
        assertTrue("03:15 should be quiet", NotificationRules.isInQuietHours(timeAt(2026, 12, 13, 3, 15)));
        assertTrue("07:59 should be quiet", NotificationRules.isInQuietHours(timeAt(2026, 12, 13, 7, 59)));
        assertFalse("08:00 should not be quiet", NotificationRules.isInQuietHours(timeAt(2026, 12, 13, 8, 0)));
    }

    private static void testAdjustForQuietHoursLateNight() {
        long input = timeAt(2026, 12, 13, 23, 30);
        long adjusted = NotificationRules.adjustForQuietHours(input);
        long expected = timeAt(2026, 12, 14, 9, 0);
        assertEquals("23:30 should shift to 09:00 next day", expected, adjusted);
    }

    private static void testAdjustForQuietHoursEarlyMorning() {
        long input = timeAt(2026, 12, 13, 4, 20);
        long adjusted = NotificationRules.adjustForQuietHours(input);
        long expected = timeAt(2026, 12, 13, 9, 0);
        assertEquals("04:20 should shift to 09:00 same day", expected, adjusted);
    }

    private static void testAdjustForQuietHoursDaytime() {
        long input = timeAt(2026, 12, 13, 14, 15);
        long adjusted = NotificationRules.adjustForQuietHours(input);
        assertEquals("14:15 should remain unchanged", input, adjusted);
    }

    private static long timeAt(int year, int month1Based, int day, int hour, int minute) {
        Calendar c = Calendar.getInstance();
        c.set(Calendar.YEAR, year);
        c.set(Calendar.MONTH, month1Based - 1);
        c.set(Calendar.DAY_OF_MONTH, day);
        c.set(Calendar.HOUR_OF_DAY, hour);
        c.set(Calendar.MINUTE, minute);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    private static void assertTrue(String name, boolean cond) {
        if (cond) {
            passed++;
            System.out.println("[PASS] " + name);
        } else {
            failed++;
            System.err.println("[FAIL] " + name);
        }
    }

    private static void assertFalse(String name, boolean cond) {
        assertTrue(name, !cond);
    }

    private static void assertEquals(String name, long expected, long actual) {
        if (expected == actual) {
            passed++;
            System.out.println("[PASS] " + name);
        } else {
            failed++;
            System.err.println("[FAIL] " + name + " (expected=" + expected + ", actual=" + actual + ")");
        }
    }
}
