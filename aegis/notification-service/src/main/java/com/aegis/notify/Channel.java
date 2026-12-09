package com.aegis.notify;

/** A delivery channel. Production versions would call Twilio / SMTP / FCM; these log for the demo. */
public interface Channel {
    String name();
    void send(AlertRequest alert, String recipientGroup);
}
