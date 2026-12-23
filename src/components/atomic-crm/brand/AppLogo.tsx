import { useConfigurationContext } from "../root/ConfigurationContext";
import {
  defaultDarkModeLogo,
  defaultLightModeLogo,
  defaultTitle,
} from "../root/defaultConfiguration";
import { BrandMark, type BrandAnimation, type BrandSize } from "./BrandMark";

interface AppLogoProps {
  size?: BrandSize;
  animate?: BrandAnimation;
  /** Shown under the name; "Goldland CRM" suits the standard title. */
  tagline?: string;
  monogramOnly?: boolean;
  stacked?: boolean;
  decorative?: boolean;
  /** Classes for an uploaded logo image. */
  imageClassName?: string;
  className?: string;
}

/** "Connect" for the standard title; a renamed app shows its own name. */
const brandName = (title: string | undefined) =>
  !title || title === defaultTitle ? "Connect" : title;

/**
 * The app's logo: the animated Connect mark, unless an administrator uploaded
 * their own logo in Settings, which is then shown as an image.
 */
export const AppLogo = ({
  imageClassName = "h-7 w-auto shrink-0 object-contain",
  ...mark
}: AppLogoProps) => {
  const { darkModeLogo, lightModeLogo, title } = useConfigurationContext();
  const isDefault =
    darkModeLogo === defaultDarkModeLogo &&
    lightModeLogo === defaultLightModeLogo;
  if (isDefault) {
    return <BrandMark name={brandName(title)} {...mark} />;
  }
  const alt = mark.decorative ? "" : title;
  return (
    <>
      <img
        className={`[.light_&]:hidden ${imageClassName}`}
        src={darkModeLogo}
        alt={alt}
      />
      <img
        className={`[.dark_&]:hidden ${imageClassName}`}
        src={lightModeLogo}
        alt={alt}
      />
    </>
  );
};
