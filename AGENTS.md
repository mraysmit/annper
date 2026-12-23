# One suite: identical look, feel and usability

annper, Unify and Query Studio are parts of one suite of applications. **Their look, feel and usability must be identical, and all of them follow Unify.** This is a firm requirement from the user. Do not propose exceptions to it.

- **Follow Unify.** Use Unify's colours, fonts, spacing, icons, corners and focus styles, as defined by its mockup in `../unify/ui-mockup` (Unify decision D16). The annper prototype remains the reference for what annper does. Where its look differs from Unify's, Unify's look wins.
- **Same stack.** React, strict TypeScript, Vite, React Router, Ant Design and its icons, Recharts, RTK Query, Zustand and Zod, at the same versions in every product.
- **Same behaviour.** Navigation, tabs, forms, tables, menus, dialogs, messages, loading, empty and error states, keyboard shortcuts and wording work the same way in every product.
- **Check first.** Before designing or changing a screen, look at how Unify does the same thing and match it. If Unify has nothing comparable, ask the user before inventing a pattern. Treat the Unify project as read-only from here.

# Read-only prototype

Treat `prototype/` and `Start-Annper-Demo.cmd` as read-only visual and functional references. Preserve the prototype configuration, fixtures, demo, validation scripts and associated prototype tests. Build Workspace, Studio, the Java services and their tests independently of these files. Keep the existing modularity experiment separate from production.

Do not edit, move, delete, refactor, regenerate or migrate prototype files. Keep formatters, dependency installation, build output and test updates away from them. Use observed behavior to write independent production code and tests. Do not import or package prototype code, assets or fixtures.
