package com.aegis.notify;

import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class EscalationServiceTest {
    private EscalationService svc() {
        return new EscalationService(List.of(new Channels.Dashboard(), new Channels.Email(), new Channels.Sms(), new Channels.Siren()), 10);
    }
    private AlertRequest alert(String sev) { return new AlertRequest("Chennai", "flood", sev, 80, "test"); }

    @Test void criticalUsesAllChannels() {
        assertEquals(4, svc().handle(alert("Critical")).channels().size());
    }
    @Test void duplicateWithinCooldownIsSuppressed() {
        var s = svc(); s.handle(alert("High"));
        assertTrue(s.handle(alert("High")).suppressed());
    }
    @Test void escalationBypassesCooldown() {
        var s = svc(); s.handle(alert("High"));
        assertFalse(s.handle(alert("Critical")).suppressed());
    }
    @Test void lowIsNeverSent() {
        assertTrue(svc().handle(alert("Low")).suppressed());
    }
}
