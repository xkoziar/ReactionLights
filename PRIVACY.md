# Privacy

Reaction Lights does not require an account or run a player database on a server. It has no in-app advertising or analytics service.

- Profiles, preferences, reaction times, session dates and match scores are stored in the app's local files. The app alternates between two snapshots for recovery.
- Bluetooth is used to discover lights, send commands and receive hit notifications. Android stores connection state and peripheral identifiers locally to handle reconnects. Older Android versions may require location permission to scan for Bluetooth devices.
- Quick play does not create a persistent player profile. In a match with named players, their histories include the scoreboard, with unassigned participants shown as guests.
- Delete a profile from its player page. Other players retain their own match records with the deleted name removed. Device backups may retain earlier copies according to your OS settings.
- Clearing app data or uninstalling can erase your local history. There is no built-in account recovery or cloud sync.

Development builds connect to a development server. Do not include real player data or device identifiers when sharing screenshots or diagnostic logs.
