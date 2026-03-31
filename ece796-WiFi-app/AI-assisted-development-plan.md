# AI-Assisted Development Plan

## Purpose
This document captures an AI-assisted plan for completing the Expo-based ESP32-S3 IMU Wi-Fi monitoring app in this workspace.

## Step-by-Step Plan
1. **Review the task requirements**
   - Confirm the app needs a mobile dashboard for ESP32-S3 IMU monitoring over Wi-Fi.
   - Identify the required user flows: configure connection settings, start/stop streaming, view live IMU values, inspect recent analysis data, and review logs.

2. **Inspect the project structure**
   - Verify the Expo Router entry points in [app/_layout.tsx](app/_layout.tsx) and [app/(tabs)/_layout.tsx](app/(tabs)/_layout.tsx).
   - Locate the main dashboard screen in [app/(tabs)/index.tsx](app/(tabs)/index.tsx).

3. **Define the screen architecture**
   - Use a single primary screen to manage the IMU dashboard state.
   - Split the UI into three logical panels:
     - **Monitor** for controls, packet stats, and live sensor values.
     - **Analysis** for recent trends and logs.
     - **Config** for IP, protocol, and port settings.

4. **Design the state model**
   - Track network settings with `protocol`, `ipAddress`, `tcpPort`, and `udpPort`.
   - Track connection lifecycle with `isConnected`, `isStreaming`, and `isRecording`.
   - Track telemetry using `imuData`, `history`, `packetsReceived`, `packetsLost`, and `logs`.
   - Use refs for timer control and generated IDs.

5. **Implement connection and streaming behavior**
   - Build `startStreaming()` to simulate device connection, mark the socket as active, and begin timed IMU updates.
   - Build `stopStreaming()` to clear timers, stop updates, and add shutdown logs.
   - Build `toggleRecording()` to simulate CSV recording state changes.

6. **Implement telemetry updates**
   - Generate IMU samples on a fixed interval.
   - Update acceleration, gyroscope, and orientation values.
   - Append bounded history data for lightweight charting.
   - Increment packet counters and occasionally simulate packet loss.

7. **Bind state to UI panels**
   - Show live values and status badges in the **Monitor** panel.
   - Show trend bars, recent samples, and log output in the **Analysis** panel.
   - Show editable Wi-Fi configuration inputs in the **Config** panel.

8. **Polish the mobile UI**
   - Use a dark industrial dashboard theme consistent with the ESP32/IMU use case.
   - Add clear visual indicators for connection state, live streaming, and recording.
   - Keep controls touch-friendly and readable on smaller screens.

9. **Validate behavior**
   - Confirm panel switching works correctly.
   - Confirm stream start/stop updates logs, counters, and badges.
   - Confirm configuration changes update the displayed target endpoint.
   - Confirm history and packet statistics remain bounded and stable.

10. **Prepare documentation and submission assets**
    - Summarize the architecture, component responsibilities, and data flow.
    - Include a flowchart for quick review by instructors or teammates.

## Key Components
- **Root navigation**: [app/_layout.tsx](app/_layout.tsx)
- **Tab routing**: [app/(tabs)/_layout.tsx](app/(tabs)/_layout.tsx)
- **Main IMU dashboard**: [app/(tabs)/index.tsx](app/(tabs)/index.tsx)

## Flowchart: Key Components and Data Flow
```mermaid
flowchart TD
    A[User] --> B[Expo Router]
    B --> C[Root Layout]
    C --> D[Tab Layout]
    D --> E[HomeScreen IMU Dashboard]

    E --> F[Config State\nprotocol, ipAddress, ports]
    E --> G[Control Actions\nstartStreaming, stopStreaming, toggleRecording]
    E --> H[UI Panels\nMonitor, Analysis, Config]

    G --> I[Timer / Simulated Socket Loop]
    F --> I
    I --> J[Generated IMU Sample]
    J --> K[imuData State]
    J --> L[history State]
    J --> M[packet counters]
    G --> N[logs State]
    I --> N

    K --> O[Live Reading Tiles]
    L --> P[Trend Chart + Recent Samples]
    M --> Q[Packet Stats Cards]
    N --> R[Log Output]
    F --> S[Connection Summary]

    O --> H
    P --> H
    Q --> H
    R --> H
    S --> H
```

## Notes
- The current implementation uses simulated IMU data and connection timing to validate the mobile UI before integrating real ESP32-S3 socket communication.
- The same structure can be reused later for live TCP or UDP packets by replacing the simulated interval loop with actual network data parsing.
