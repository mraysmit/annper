# Read-only prototype

Treat `prototype/` and `Start-Annper-Demo.cmd` as read-only visual and functional references. Preserve the prototype configuration, fixtures, demo, validation scripts and associated prototype tests. Build Workspace, Studio, the Java services and their tests independently of these files. Keep the existing modularity experiment separate from production.

Do not edit, move, delete, refactor, regenerate or migrate prototype files. Keep formatters, dependency installation, build output and test updates away from them. Use observed behavior to write independent production code and tests. Do not import or package prototype code, assets or fixtures.
