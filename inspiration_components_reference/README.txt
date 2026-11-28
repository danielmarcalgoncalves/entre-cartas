Between Letters — Inspiration Component Reference

This folder contains the component source code and CSS references supplied for the Inspiration enhancement:
- FlipCard.jsx / FlipCard.css: interactive flip-card implementation based on the source supplied in the conversation (uses motion/react).
- CircularGallery.jsx / CircularGallery.css: circular gallery implementation supplied in Texto colado(6).txt and its CSS supplied in the conversation.

Important integration notes for Antigravity:
1. Treat these files as reference implementations, not as permission to copy demo content blindly.
2. Remove/override demo image URLs and placeholder gallery items. Feed CircularGallery only records derived from the app's prompts.json, with local first-party artwork/images for the gallery cards.
3. Confirm the existing React version and install/use motion only if compatible and needed. Do not duplicate an existing animation library or component already in the repository.
4. The CircularGallery implementation uses WebGL2. Add a graceful, accessible fallback for unsupported devices/browsers and test its lifecycle, resizing, and cleanup.
5. Keep the supplied behavior, interaction patterns, and CSS styling as the reference while adapting dimensions, colors, typography, and responsive behavior to the existing Between Letters visual identity.
