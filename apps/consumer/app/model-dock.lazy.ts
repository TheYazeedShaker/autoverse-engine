// The model dock on its own. It only shows once the hero has scrolled away, and it brings
// motion/react's engine with it (its marker slides by a layout animation), so the page fetches it
// once it is idle, or when the visitor first scrolls, and it is not in the page's first load (D31).
export { ModelDock as default } from "@autoverse/ui";
