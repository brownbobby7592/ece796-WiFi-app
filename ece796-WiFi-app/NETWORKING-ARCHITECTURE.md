# ESP32 IMU Wi-Fi Networking Architecture Guide

This document explains how the mobile app communicates with the ESP32-based IMU system over Wi-Fi.

It is written for someone who wants to:

- understand the current design,
- see how TCP and UDP are used,
- understand how the IMU packet is transmitted and decoded, and
- reproduce the same setup in their own project.

## 1. High-level overview

The system has two major parts:

1. **ESP32 firmware** running on the sensor device.
2. **React Native mobile app** in this repository.

The expected runtime network looks like this:

```text
Phone  <----Wi-Fi---->  ESP32 access point / ESP32 device
```

In the current app, the phone connects directly to the ESP32 over Wi-Fi using the default IP address:

- **ESP32 IP:** `192.168.4.1`

That IP strongly suggests the ESP32 is acting as a **Wi-Fi access point** rather than joining an existing home or lab router.

## 2. Why both TCP and UDP are used

The app uses **two kinds of network traffic**:

### A. TCP control channel

TCP is used for setup and status messages.

Why TCP is a good fit here:

- it is connection-oriented,
- it guarantees ordered delivery,
- it is reliable for short text commands,
- it is a good choice for configuration and debug/status responses.

### B. TCP or UDP data channel

The actual IMU stream can use either:

- **TCP** for reliable packet delivery, or
- **UDP** for lower-overhead, low-latency streaming.

This lets the same app support two operating modes:

- **TCP mode:** better when reliability matters most.
- **UDP mode:** better when fast live telemetry matters more than guaranteed delivery.

## 3. Ports used by the app

The main networking constants are defined in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L57-L68).

The app currently uses these ports:

- **TCP control port:** `3335`
- **TCP data port:** `3334` (default UI value)
- **UDP data port:** `3333` (default UI value)

The control port is fixed in code:

- `CONTROL_TCP_PORT = 3335`

The data ports are user-editable in the app configuration screen.

## 4. Connection model

When the user starts streaming, the app does the following:

1. Validates the configured TCP and UDP port values.
2. Clears any old sockets and telemetry state.
3. Opens a **TCP control connection** to the ESP32 on port `3335`.
4. Sends a text command telling the ESP32 which data mode to use.
5. Starts receiving IMU data over either TCP or UDP.

This logic lives in `startStreaming()` in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L419-L509).

## 5. Control channel behavior

The control socket is always TCP.

The app opens it like this conceptually:

- host = configured ESP32 IP address
- port = `3335`
- timeout = 4 seconds

After the control socket connects, the app sends one of these command sequences:

### If TCP streaming is selected

```text
SET MODE=TCP TCP_PORT=3334
STATUS
```

### If UDP streaming is selected

```text
SET MODE=UDP UDP_PORT=3333
STATUS
```

Those exact command strings are built in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L442-L446).

### What these commands mean

- `SET MODE=TCP ...` tells the ESP32 to start serving IMU data over a TCP socket.
- `SET MODE=UDP ...` tells the ESP32 to start sending IMU data as UDP datagrams.
- `STATUS` asks the ESP32 to report back a human-readable status line.

Any text returned by the ESP32 on the control socket is buffered line-by-line and added to the in-app log. That handling is implemented in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L492-L507).

## 6. Data channel behavior

### TCP data mode

If the app is in TCP mode:

1. The control socket tells the ESP32 which TCP port to use.
2. The app opens a second TCP connection to that data port.
3. Binary IMU packets arrive as a byte stream.
4. The app accumulates bytes in a buffer.
5. The app searches that buffer for complete 33-byte packets.

This is handled in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L450-L473).

### UDP data mode

If the app is in UDP mode:

1. The control socket tells the ESP32 which UDP port to send to.
2. The app opens a UDP listener on that local port.
3. The ESP32 sends datagrams to the phone.
4. Each received datagram is passed to the packet parser.

This is handled in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L475-L490).

### Practical difference

- In **TCP mode**, the app must reconstruct individual packets from a continuous stream.
- In **UDP mode**, each message is already separated as a datagram, but packets may be dropped by the network.

## 7. Packet framing

The IMU binary packet format is decoded in `parseFirmwarePacket()` in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L216-L252).

The app expects every packet to be exactly:

- **33 bytes long**

Each packet must begin with a 3-byte header:

- `0xAA 0xAA 0xAA`

These constants are defined in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L57-L64).

### Why a header is needed

The header lets the app find packet boundaries, especially in TCP mode where data may arrive split across reads or multiple packets may arrive together.

The packet extraction logic is implemented in `extractPackets()` in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L254-L280).

## 8. Binary packet layout

The packet layout used by the app is:

| Byte offset | Size | Type | Meaning |
|---|---:|---|---|
| 0 | 3 | bytes | Packet header = `0xAA 0xAA 0xAA` |
| 3 | 4 | `uint32` little-endian | Packet counter |
| 7 | 4 | `uint32` little-endian | Lower 32 bits of timestamp in microseconds |
| 11 | 4 | `uint32` little-endian | Upper 32 bits of timestamp in microseconds |
| 15 | 2 | `int16` little-endian | Raw accel X |
| 17 | 2 | `int16` little-endian | Raw accel Y |
| 19 | 2 | `int16` little-endian | Raw accel Z |
| 21 | 2 | `int16` little-endian | Raw gyro X |
| 23 | 2 | `int16` little-endian | Raw gyro Y |
| 25 | 2 | `int16` little-endian | Raw gyro Z |
| 27 | 2 | `uint16` little-endian | Quaternion `qx` stored as half-float |
| 29 | 2 | `uint16` little-endian | Quaternion `qy` stored as half-float |
| 31 | 2 | `uint16` little-endian | Quaternion `qz` stored as half-float |

Total = `33 bytes`

## 9. How the app converts raw packet data into engineering units

Once a full packet is found, the app performs several decoding steps.

### A. Counter

The counter is used to detect packet loss.

- If the new counter is more than 1 greater than the previous counter, the app increments the lost packet count.

This logic is part of `ingestPacket()` in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L357-L398).

### B. Timestamp

The packet timestamp is reconstructed from two 32-bit values into a single microsecond timestamp:

$$
timestampUs = low32 + high32 \cdot 2^{32}
$$

### C. Acceleration scaling

The raw accelerometer values are scaled using:

$$
accel\_scale = \left(\frac{0.061}{1000}\right) \cdot 9.80665
$$

This converts raw LSB values into **m/s²**.

### D. Gyroscope scaling

The raw gyroscope values are scaled using:

$$
gyro\_scale = \frac{4.375}{1000}
$$

This converts raw LSB values into **degrees per second**.

### E. Quaternion decoding

The packet stores:

- `qx`
- `qy`
- `qz`

as 16-bit half-precision floats.

The app converts those values using `halfFloatToNumber()` in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L157-L176).

Then it reconstructs `qw` as:

$$
q_w = \sqrt{\max(0, 1 - (q_x^2 + q_y^2 + q_z^2))}
$$

### F. Euler angle conversion

The app converts the quaternion into:

- roll,
- pitch,
- yaw

using `quaternionToEulerDegrees()` in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L178-L195).

## 10. How packet parsing works in practice

### In TCP mode

TCP does **not** preserve your application packet boundaries.

That means the phone might receive:

- half of one IMU packet,
- one full IMU packet,
- or several IMU packets at once.

To handle that, the app:

1. appends newly received bytes to a saved buffer,
2. scans for the `0xAA 0xAA 0xAA` header,
3. extracts each complete 33-byte packet,
4. keeps any leftover bytes for the next read.

That is why `tcpDataBufferRef` and `extractPackets()` exist.

### In UDP mode

UDP preserves message boundaries, but it does **not** guarantee delivery.

So the app can treat each datagram as a chunk of packet data, but it still uses the same packet extraction logic in case:

- multiple packets arrive in one datagram, or
- a malformed datagram needs to be ignored safely.

## 11. How the app tracks live telemetry

After a packet is decoded, `ingestPacket()` updates several pieces of state:

- latest IMU values,
- packets received,
- packets lost,
- estimated sample rate,
- rolling history for analysis plots.

The app estimates sample rate by keeping packet arrival timestamps from the last second and counting how many arrived during that time window.

The history buffer is intentionally bounded:

- `MAX_HISTORY_POINTS = 3600`

The analysis plots use a rolling time window of:

- `ANALYSIS_WINDOW_MS = 30000`

So the analysis panel always shows the last **30 seconds** of data.

## 12. Wi-Fi expectations for the phone

For the system to work at runtime, the Android phone must be on the same network as the ESP32.

In the current setup, that usually means:

1. the ESP32 creates a Wi-Fi access point,
2. the phone joins that access point,
3. the app connects to `192.168.4.1`.

If the phone is not connected to the ESP32 network, the app cannot reach the control or data ports.

## 13. End-to-end sequence

Here is the full startup flow in plain language:

1. User opens the app.
2. User enters or accepts the ESP32 IP and ports.
3. User chooses `TCP` or `UDP` streaming mode.
4. User presses **Start Stream**.
5. App opens TCP control connection to port `3335`.
6. App tells ESP32 which streaming mode and data port to use.
7. App opens the selected data channel.
8. ESP32 starts transmitting binary IMU packets.
9. App parses the packets, scales the measurements, and updates the UI.
10. App logs status messages and tracks sample rate and packet loss.

## 14. How to reproduce this architecture yourself

If someone wanted to build a compatible ESP32 firmware and mobile app, the minimum requirements would be:

### ESP32 side

1. Start a Wi-Fi access point or join a known Wi-Fi network.
2. Expose a TCP control server on port `3335`.
3. Accept line-based text commands such as:
	- `SET MODE=TCP TCP_PORT=<port>`
	- `SET MODE=UDP UDP_PORT=<port>`
	- `STATUS`
4. In TCP mode, listen for a client on the chosen TCP data port and stream binary packets.
5. In UDP mode, send binary packets to the phone on the chosen UDP port.
6. Encode each IMU sample into the 33-byte packet format described above.

### Mobile app side

1. Join the same Wi-Fi network as the ESP32.
2. Open a TCP control socket to the ESP32.
3. Send a mode-selection command.
4. Open either a TCP data socket or UDP listener.
5. Parse packets using header-based framing.
6. Scale the raw sensor values into physical units.
7. Display live values, packet statistics, and history plots.

## 15. Why this design is reasonable

This split design is a strong fit for embedded telemetry:

- **TCP control** keeps setup simple and reliable.
- **Selectable TCP/UDP data** allows performance testing and flexible deployment.
- **Binary packets** keep bandwidth low.
- **Fixed header + fixed packet size** makes parsing simple and robust.
- **Counter field** makes packet loss measurable.
- **Timestamp field** supports timing analysis and synchronization.

## 16. Why UDP often shows more loss on Wi-Fi

This is an important point: **Wi-Fi itself does not automatically make UDP packets less important than TCP packets at the radio layer**.

For normal **unicast** traffic, 802.11 Wi-Fi still tries to deliver frames reliably at the link layer using:

- frame acknowledgements,
- retransmissions, and
- rate adaptation.

So if you compare one TCP packet and one UDP packet sent as ordinary unicast Wi-Fi traffic, the radio does not simply say “drop the UDP one first.”

The reason UDP usually shows **more visible loss** is that TCP and UDP behave very differently **above** the Wi-Fi layer.

### A. TCP hides many losses from the application

If a Wi-Fi frame is lost and link-layer retries are not enough, TCP can still recover because it has:

- sequence numbers,
- acknowledgements,
- retransmissions,
- flow control,
- congestion control.

That means a packet may be delayed, but the application still receives the missing data later.

So with TCP, poor Wi-Fi often appears as:

- more latency,
- more jitter,
- stalled bursts,

instead of obvious permanent packet loss.

### B. UDP leaves loss visible

UDP has no built-in:

- retransmission,
- ordering,
- flow control,
- congestion recovery.

So if a Wi-Fi transmission fails badly enough that the frame is not recovered, the UDP datagram is simply gone.

That loss becomes immediately visible in your telemetry stream.

In this app, that shows up as gaps in the packet `counter`, which are converted into packet loss statistics in [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L357-L398).

### C. Wi-Fi conditions that make UDP loss easier to see

On a real Wi-Fi link, several things can cause trouble:

- interference from other devices,
- weak signal strength,
- distance from the ESP32,
- antenna orientation,
- contention from other traffic,
- limited buffers on the ESP32 or phone,
- bursty transmission rates.

When any of those happen, UDP usually looks worse because there is no second chance at the transport layer.

### D. High-rate sensor streaming especially favors visible UDP loss

IMU telemetry often sends many small packets very quickly.

That makes UDP loss more noticeable because:

- packets may arrive faster than the receiver can process them,
- socket buffers can overflow,
- packets may be dropped when the system is busy,
- there is no backpressure forcing the sender to slow down.

TCP, by contrast, naturally slows the sender when the network or receiver cannot keep up.

### E. Important Wi-Fi-specific nuance

If traffic were sent as **broadcast** or **multicast** Wi-Fi frames, reliability would usually be worse because those are often sent without the same acknowledgement/retry behavior as normal unicast traffic.

But this app's design is consistent with ordinary **unicast** communication between the phone and ESP32, so the main reason UDP looks lossier here is still the lack of transport-layer recovery, not because Wi-Fi radio rules inherently punish UDP.

### F. Short version

Over Wi-Fi:

- **TCP loss is often hidden and converted into delay**.
- **UDP loss is usually exposed directly to the app**.

So UDP does not necessarily experience more raw radio errors than TCP, but it usually produces **more visible application-level packet loss**.

## 17. Source references in this repository

If you want to trace the implementation directly, start here:

- Networking constants: [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L57-L68)
- Packet decoding: [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L216-L252)
- Packet extraction: [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L254-L280)
- Telemetry ingestion: [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L357-L398)
- Stream startup and sockets: [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L419-L509)
- Analysis window and charts: [app/(tabs)/index.tsx](app/(tabs)/index.tsx#L528-L620)

## 18. One-sentence summary

The app connects to an ESP32 over Wi-Fi, uses TCP on port `3335` for control, uses either TCP or UDP for the IMU data stream, parses fixed-size 33-byte binary packets, converts them into physical motion values, and displays the results live on the phone.
