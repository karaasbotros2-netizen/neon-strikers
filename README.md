# Rocket League 2D

A browser-based 2D car-soccer game with solo play, Auto Drive, and one-on-one party matches.

## Play

Open `index.html` in a browser or serve this folder from a static web server. The game uses keyboard and touch controls. Open **SETTINGS** to remap the keyboard controls; bindings are saved locally in the browser and can be reset at any time.

## Play with a friend

1. Select **PARTY** and choose **CREATE PARTY**.
2. Share the six-character room code with one friend.
3. Your friend selects **PARTY**, enters the code, and chooses **JOIN**.

The party owner is Blue and hosts the authoritative game simulation; the guest is Orange. Matches support one guest at a time. Each player can independently toggle Auto Drive for their own car. The owner can pause or restart for both players.

Party signaling uses PeerJS's public service. Gameplay data is sent directly between browsers over WebRTC; the signaling service is used to find the room, not to host the game. Direct peer connections can expose players' public IP addresses to one another, and restrictive networks may prevent a connection if they require a TURN relay.

## GitHub Pages

The included Actions workflow publishes the root of this repository when changes are pushed to `main`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The project is static and needs no build step.

The PeerJS client is loaded from the pinned `peerjs@1.5.4` CDN URL in `index.html`; multiplayer requires an internet connection.
