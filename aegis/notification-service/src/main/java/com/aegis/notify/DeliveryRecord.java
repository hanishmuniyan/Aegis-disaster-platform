package com.aegis.notify;

import java.time.Instant;
import java.util.List;

public record DeliveryRecord(String region, String hazard, String severity, List<String> channels,
                             String recipients, boolean suppressed, Instant at) {}
