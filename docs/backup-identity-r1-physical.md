# Prep Calculator v1.3.1 TEST — Backup Identity Hotfix Revision 1
Use the standalone TEST installation only. Use disposable synthetic forecasts/backups (never real store data). Do not clear browser storage, delete the installed app, or overwrite real data to test restores. Keep private backup files locally.
- [ ] 1. Install controlled update and verify v1.3.1 TEST Revision 1 and exact deployment commit.
- [ ] 2. Compare existing Morning forecasts, carryover, completed days, history and buffers.
- [ ] 3. Morning export defaults to prep-test-backup.json and opens as a JSON backup.
- [ ] 4. Restore an older valid, differently named synthetic Morning backup (including prep-backup.json or prep-test-backup.json) in a disposable TEST dataset.
- [ ] 5. Export and round-trip a new synthetic Morning backup; compare contents.
- [ ] 6. Afternoon store draft backup defaults to prep-afternoon-TEST-draft.json; verify existing draft.
- [ ] 7. Synthetic workspace backup defaults to prep-afternoon-SYNTHETIC-draft.json; warnings persist.
- [ ] 8. Switch between the three workspaces; independent data stays intact; wrong-workspace restore rejects.
- [ ] 9. On disposable synthetic Morning data only, confirm deletion and clear recovery exports use prep-test-before-delete.json and prep-test-before-clear.json; restore recovery.
- [ ] 10. Calendar/Rolling preference persists; Monday–Sunday dates, navigation and report ranges remain correct.
- [ ] 11. Weekly PDF, print and CSV retain exact dates and amounts; daily output remains correct.
- [ ] 12. Offline reopen and backup export work with exact filename and contents.
- [ ] 13. Controlled update/reopen preserves preferences and all existing workspace data without reinstall or reset.
- [ ] 14. Portrait/landscape, theme, navigation, keyboard, TEST and synthetic warnings remain usable.
Report each result with exact build SHA. Production and both Hub repositories remain pending separate explicit approval.
