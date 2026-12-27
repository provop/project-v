# Architecture

Project V runs locally as a React and Vite progressive web app. IndexedDB stores the workspace in transactions. JSON backups carry the data between browsers. This redesign keeps the same storage schema.

The introduction uses Lenis for smooth scrolling and a GSAP ScrollTrigger timeline for the landscape and gallery. The animation is scoped to the introduction. Reduced motion uses normal document flow. Leaving the introduction removes the scroll handlers and returns the workspace to native scrolling.

Vite bundles the DM Sans and IBM Plex Mono fonts locally. The production service worker precaches the app, icons and new WebP artwork. The application needs no credentials or external runtime services.
