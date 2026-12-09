package com.aegis.notify;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

public final class Channels {
    private Channels() {}

    abstract static class Logging implements Channel {
        private static final Logger log = LoggerFactory.getLogger(Channels.class);
        public void send(AlertRequest a, String group) {
            log.info("[{}] -> {} | {} {} risk in {} (score {})", name(), group, a.severity(), a.hazard(), a.region(), a.score());
        }
    }
    @Component static class Dashboard extends Logging { public String name() { return "DASHBOARD"; } }
    @Component static class Email extends Logging { public String name() { return "EMAIL"; } }
    @Component static class Sms extends Logging { public String name() { return "SMS"; } }
    @Component static class Siren extends Logging { public String name() { return "AUTHORITY_HOTLINE"; } }
}
