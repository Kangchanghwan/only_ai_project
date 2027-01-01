# Privacy Policy

Last updated: 2026-12-28

## Overview

This Privacy Policy describes how we collect, use, and handle your information when you use our image and file sharing service.

## Information We Collect

### Temporary Storage
- **Files and Images**: Files you upload are temporarily stored in our system and are accessible via a unique room code.
- **Text Content**: Text you share is delivered to the other devices in the same sharing scope and kept on the server for a limited time (see Data Storage and Retention), so devices that join or reload within that time still receive it. Unless you turn on the password lock, text in the "Same network" and "Everyone" scopes is kept as plain text and anyone in that scope can read it. With the lock on, or in a 1:1 or group room, it is encrypted in your browser and only the ciphertext is kept. Text content is never written to server logs or analytics.
- **Room Codes**: Unique identifiers used to connect users to shared rooms.

### Automatic Information
- **Connection Data**: We collect basic connection information to maintain real-time synchronization between users.
- **Usage Analytics**: We use Google Analytics 4 to count visits and feature use, such as how many files were shared and their type and size range. We do not send file names, text content, or room codes to it.
- **Server Logs**: Request logs are kept to find errors. File names are reduced to their extension, room codes are shortened, and the last part of the IP address is hidden (for example, 123.45.67.x) before they are written.
- **Security Alerts**: To notice attacks (for example, repeated failed authentication), we count suspicious requests per IP address in memory only. The IP address is not included in the alerts and is not written to logs by this check. We also count requests we turned away because too many arrived at once; that count uses no IP address.

## How We Use Your Information

We use the collected information to:
- Provide and maintain our file sharing service
- Enable real-time synchronization between users
- Improve and optimize our service
- Monitor and analyze usage patterns

## Data Storage and Retention

- **Temporary Storage**: All uploaded files and shared content are temporary. We do not permanently store your files.
- **Files**: Deleted 10 minutes after every device leaves the "Same network" or "Everyone" scope, and after about 1 day at most. Files in 1:1 and group rooms are kept for about 1 day.
- **Text**:
  - Same network: kept while a device is in the room, for up to 1 day, and deleted 10 minutes after every device leaves.
  - Everyone: deleted 10 minutes after it is sent.
  - 1:1 and group rooms: only ciphertext is kept, for up to 1 day.
- **Automatic Deletion**: Files and data may be automatically deleted after a certain period of inactivity.
- **No Long-term Storage**: We do not maintain long-term archives of your shared content.

## Data Sharing

We do not sell, trade, or otherwise transfer your information to third parties. Your files and content are only accessible to:
- Users who have the specific room code
- Our service infrastructure for the purpose of file delivery and synchronization

## Clipboard Share Printing (Windows app)

Clipboard Share Printing is a companion app that prints files on the printer connected to your PC. It has no account and no analytics.

- **What it sends to our server**: the app version, the Windows platform name, a random device ID created on your PC, and connection messages used to find other devices. Our server also sees your public IP address, which it uses to match devices on the same network.
- **What other devices see**: devices on the same network can see that a printing PC is available, its assigned nickname, the names of its printers, and the status of jobs they sent.
- **Files, same Wi-Fi**: a file sent over a direct connection goes from the phone or tablet to the PC without passing through our server.
- **Files, approval requests**: if a direct connection isn't possible, or you require approval, the PC downloads the file you shared from our temporary storage to count pages, and again when you approve it.
- **What stays on the PC**: your settings, the random device ID, and a log with times, device nicknames, page counts and errors. The app does not store the files it prints or write their names to its log. Windows and your printer may keep their own print queue records.
- **Your control**: pause printing, require approval for every request, block a device, or quit from the taskbar icon. Uninstalling the app removes its settings and log.

## Security

We implement reasonable security measures to protect your data during transmission and temporary storage. However, no method of transmission over the internet is 100% secure.

## Your Rights

You have the right to:
- Access files you have uploaded (via your room code)
- Delete your content at any time
- Discontinue use of our service

## Cookies and Tracking

We may use essential cookies to maintain your session and provide our service. We do not use tracking cookies for advertising purposes.

## Third-Party Services

Our service may use third-party services for:
- File storage (Cloudflare R2)
- Real-time communication (WebSocket connections)
- Analytics (Google Analytics 4)

These services may have their own privacy policies.

## Children's Privacy

Our service is not directed to children under 13 years of age. We do not knowingly collect personal information from children.

## Changes to This Policy

We may update this Privacy Policy from time to time. We will notify users of any material changes by updating the "Last updated" date.

## Contact

If you have questions about this Privacy Policy, please contact us through our [GitHub repository](https://github.com/Kangchanghwan/only_ai_project/issues).

## Open Source

This project is open source. You can review our code and practices at:
https://github.com/Kangchanghwan/only_ai_project

## Compliance

This service is provided as-is for file sharing purposes. By using this service, you acknowledge and agree to this Privacy Policy.
