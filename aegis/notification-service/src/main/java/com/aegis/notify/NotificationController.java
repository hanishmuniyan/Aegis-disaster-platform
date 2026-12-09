package com.aegis.notify;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin
public class NotificationController {
    private final EscalationService service;

    public NotificationController(EscalationService service) { this.service = service; }

    @PostMapping("/notify")
    public DeliveryRecord notify(@Valid @RequestBody AlertRequest alert) { return service.handle(alert); }

    @GetMapping("/notifications")
    public List<DeliveryRecord> history() { return service.history(); }

    @GetMapping("/health")
    public Map<String, String> health() { return Map.of("status", "UP"); }
}
