package com.aegis.notify;

import jakarta.validation.constraints.NotBlank;

/** Incoming alert from the Node backend. */
public record AlertRequest(@NotBlank String region, @NotBlank String hazard,
                           @NotBlank String severity, double score, String message) {}
