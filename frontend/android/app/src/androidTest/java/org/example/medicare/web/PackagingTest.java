package org.example.medicare.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Runs on a device or emulator: the pages are inside the app, and its data is never backed up. */
@RunWith(AndroidJUnit4.class)
public class PackagingTest {

    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    @Test
    public void pagesArePackedInTheApp() throws Exception {
        assertEquals("org.example.medicare.web", app.getPackageName());
        assertTrue(Arrays.asList(app.getAssets().list("public")).containsAll(Arrays.asList("index.html", "login.html", "dashboard.html")));
    }

    @Test
    public void sessionIsNotBackedUp() {
        assertFalse((app.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP) != 0);
    }
}
