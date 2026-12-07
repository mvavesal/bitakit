'use client';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  type CarouselApi,
} from '@bitakit/ui/components';

/** One picture of the viewer: its address and what it shows. */
export type ViewedPicture = { readonly src: string; readonly alt: string };

/**
 * Pictures at the size of the screen, in the shared Dialog over the page (`size="full"`): the one
 * at `index` first, the others a swipe, an arrow or an arrow key away. `index` null keeps it
 * closed; Escape, the close button or a click beside it call `onClose`, and focus returns to what
 * opened it. The heading names `title` and which picture shows, so a screen reader follows along.
 */
export function PictureViewer({
  title,
  pictures,
  index,
  onClose,
}: {
  title: string;
  pictures: readonly ViewedPicture[];
  index: number | null;
  onClose: () => void;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(index ?? 0);
  useEffect(() => {
    if (index !== null) setCurrent(index);
  }, [index]);
  useEffect(() => {
    if (!api) return;
    const select = () => setCurrent(api.selectedScrollSnap());
    api.on('select', select);
    return () => {
      api.off('select', select);
    };
  }, [api]);
  // The carousel moves with the arrow keys while focus is inside it; the dialog passes the keys
  // on from anywhere else in it, such as its close button.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || !api) return;
    if (event.key === 'ArrowLeft') api.scrollPrev();
    else if (event.key === 'ArrowRight') api.scrollNext();
  };
  // Radix hands focus back only to a DialogTrigger; the viewer has none (any picture opens it),
  // so it remembers what had focus when it opened and returns there on closing.
  const opener = useRef<Element | null>(null);
  const several = pictures.length > 1;
  return (
    <Dialog open={index !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        size="full"
        onKeyDown={onKeyDown}
        onOpenAutoFocus={() => {
          opener.current = document.activeElement;
        }}
        onCloseAutoFocus={(event) => {
          if (!(opener.current instanceof HTMLElement)) return;
          event.preventDefault();
          opener.current.focus();
          opener.current = null;
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription aria-live="polite">
            {several ? `Picture ${current + 1} of ${pictures.length}` : (pictures[0]?.alt ?? '')}
          </DialogDescription>
        </DialogHeader>
        {index !== null && (
          <Carousel
            setApi={setApi}
            opts={{ startIndex: index, duration: 20 }}
            aria-label={`${title}, pictures`}
          >
            <CarouselContent>
              {pictures.map((picture) => (
                <CarouselItem key={picture.src} className="flex items-center justify-center">
                  <img
                    src={picture.src}
                    alt={picture.alt}
                    className="max-h-[calc(100svh-11rem)] w-auto max-w-full rounded-xl object-contain"
                  />
                </CarouselItem>
              ))}
            </CarouselContent>
            {several && (
              <>
                <CarouselPrevious className="left-3" />
                <CarouselNext className="right-3" />
              </>
            )}
          </Carousel>
        )}
      </DialogContent>
    </Dialog>
  );
}
