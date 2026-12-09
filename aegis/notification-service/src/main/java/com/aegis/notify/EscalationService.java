package com.aegis.notify;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Routes alerts by severity and suppresses duplicates within a cooldown window,
 * unless the severity has escalated (a worse alert always goes through).
 */
@Service
public class EscalationService {
    private static final List<String> ORDER = List.of("Low", "Moderate", "High", "Critical");

    private final Map<String, Channel> channels = new HashMap<>();
    private final Map<String, Instant> lastSent = new ConcurrentHashMap<>();
    private final Map<String, Integer> lastRank = new ConcurrentHashMap<>();
    private final List<DeliveryRecord> history = new CopyOnWriteArrayList<>();
    private final Duration cooldown;

    public EscalationService(List<Channel> all, @Value("${aegis.cooldown-minutes:10}") long minutes) {
        all.forEach(c -> channels.put(c.name(), c));
        this.cooldown = Duration.ofMinutes(minutes);
    }

    public DeliveryRecord handle(AlertRequest a) {
        int rank = ORDER.indexOf(a.severity());
        String key = a.region() + ":" + a.hazard();
        Instant now = Instant.now();
        Instant prev = lastSent.get(key);
        boolean escalated = rank > lastRank.getOrDefault(key, -1);
        boolean inCooldown = prev != null && Duration.between(prev, now).compareTo(cooldown) < 0;

        if (rank < 1 || (inCooldown && !escalated)) {
            return record(a, List.of(), "none", true, now);
        }
        List<String> names = switch (rank) {
            case 1 -> List.of("DASHBOARD");
            case 2 -> List.of("DASHBOARD", "EMAIL", "SMS");
            default -> List.of("DASHBOARD", "EMAIL", "SMS", "AUTHORITY_HOTLINE");
        };
        String group = rank >= 3 ? "district-authority + citizens" : rank == 2 ? "duty-officers + subscribers" : "monitoring-desk";
        names.forEach(n -> channels.get(n).send(a, group));
        lastSent.put(key, now);
        lastRank.put(key, rank);
        return record(a, names, group, false, now);
    }

    private DeliveryRecord record(AlertRequest a, List<String> ch, String group, boolean suppressed, Instant at) {
        DeliveryRecord r = new DeliveryRecord(a.region(), a.hazard(), a.severity(), ch, group, suppressed, at);
        history.add(0, r);
        return r;
    }

    public List<DeliveryRecord> history() { return history.stream().limit(50).toList(); }
}
