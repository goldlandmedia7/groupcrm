import {
  lazy,
  type ComponentType,
  type LazyExoticComponent,
  type ReactElement,
} from "react";

/** `React.lazy` for a component that its module exports by name. */
export const lazyNamed = <Name extends string, Props extends object>(
  load: () => Promise<
    Record<Name, (props: Props) => ReactElement | null | undefined>
  >,
  name: Name,
): LazyExoticComponent<ComponentType<Props>> =>
  lazy(async () => ({
    default: (await load())[name] as ComponentType<Props>,
  }));
