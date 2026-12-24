/** Embla may disable loop when the slides cannot fill the viewport. */
export function advanceCarousel(api: {
  canScrollNext: () => boolean;
  scrollNext: () => void;
  scrollTo: (index: number) => void;
}) {
  if (api.canScrollNext()) api.scrollNext();
  else api.scrollTo(0);
}