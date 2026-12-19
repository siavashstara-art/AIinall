package ai.aiinall.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;

import org.junit.Test;

public class AppConfigUnitTest {
    @Test
    public void applicationPackageMatchesExpectedIdentity() {
        String pkg = MainActivity.class.getPackage().getName();
        assertEquals("ai.aiinall.app", pkg);
    }

    @Test
    public void mainActivityClassIsPresent() {
        assertNotNull(MainActivity.class);
        assertFalse(MainActivity.class.getSimpleName().isEmpty());
    }
}
