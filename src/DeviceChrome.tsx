import type { CSSProperties, ReactNode } from 'react';
import type { DevicePreset } from './devices';

interface DeviceChromeProps {
  device: DevicePreset;
  showFrame: boolean;
  children: ReactNode;
}

const Shell = ({
  radius,
  padding,
  style,
  children,
}: {
  radius: number;
  padding: number;
  style?: CSSProperties;
  children: ReactNode;
}) => (
  <div
    className="device-shell"
    style={{ borderRadius: `${radius}px`, padding: `${padding}px`, ...style }}
  >
    {children}
  </div>
);

const Screen = ({ radius, children }: { radius: number; children: ReactNode }) => (
  <div className="device-screen" style={{ borderRadius: `${radius}px` }}>
    {children}
  </div>
);

const IPhoneIsland = ({ device }: { device: DevicePreset }) => {
  const width = Math.round(device.width * 0.32);
  const height = Math.round(device.width * 0.096);
  return (
    <div className="hw-notch-row" aria-hidden="true">
      <div
        className="hw-island"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          borderRadius: `${height}px`,
          marginTop: '11px',
        }}
      />
    </div>
  );
};

const IPhoneNotch = ({ device }: { device: DevicePreset }) => {
  const width = Math.round(device.width * 0.535);
  const height = Math.round(device.width * 0.082);
  return (
    <div className="hw-notch-row" aria-hidden="true">
      <div
        className="hw-notch"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          borderBottomLeftRadius: `${height * 0.62}px`,
          borderBottomRightRadius: `${height * 0.62}px`,
        }}
      />
    </div>
  );
};

const CameraBar = () => (
  <div className="hw-desktop-top" aria-hidden="true">
    <div className="hw-menu-dots">
      <i />
      <i />
      <i />
    </div>
    <div className="hw-cambox">
      <span className="hw-cam-lens" />
      <span className="hw-cam-dot" />
    </div>
  </div>
);
const PunchHole = ({ device }: { device: DevicePreset }) => {
  const size = 10;
  const top = Math.round(device.height * 0.014);
  return (
    <div className="hw-punch" style={{ top: `${top}px`, width: `${size}px`, height: `${size}px` }} aria-hidden="true" />
  );
};

const HomeButton = () => (
  <div className="hw-home-bar" aria-hidden="true">
    <div className="hw-home-button">
      <span />
    </div>
  </div>
);

const hasOwnFrame = (d: DevicePreset) => d.showFrame && d.notch !== 'none';

export function DeviceChrome({ device, showFrame, children }: DeviceChromeProps) {
  if (device.family === 'laptop') {
    return (
      <div className="hw-laptop" style={{ maxWidth: `${device.width}px` }}>
        {showFrame && <div className="hw-laptop-bezel"><CameraBar /></div>}
        <div
          className="device-screen"
          style={{ borderRadius: `${device.screenRadius}px`, borderTopLeftRadius: '2px', borderTopRightRadius: '2px' }}
        >
          {children}
        </div>
        {showFrame && (
          <div className="hw-laptop-chin" aria-hidden="true">
            <span>HIGEN</span>
          </div>
        )}
        {showFrame && <div className="hw-laptop-base" aria-hidden="true" />}
      </div>
    );
  }

  if (!showFrame || !hasOwnFrame(device)) {
    const radius = device.screenRadius;
    return (
      <div className="device-bare">
        <div
          className="frame-body"
          style={{ borderRadius: `${radius}px`, maxWidth: `${device.width}px`, margin: '0 auto' }}
        >
          {children}
        </div>
      </div>
    );
  }

  if (device.notch === 'punch-hole') {
    return (
      <Shell radius={device.cornerRadius} padding={device.bezel} style={{ maxWidth: `${device.width + device.bezel * 2}px` }}>
        <Screen radius={device.screenRadius}>
          <PunchHole device={device} />
          {children}
        </Screen>
        <div className="hw-side-btn right android" />
      </Shell>
    );
  }

  const isAppleMobile = device.family === 'iphone';

  return (
    <Shell
      radius={device.cornerRadius}
      padding={device.bezel}
      style={{ maxWidth: `${device.width + device.bezel * 2}px` }}
    >
      <div className="hw-screen-stack">
        <Screen radius={device.screenRadius}>
          {device.notch === 'island' && <IPhoneIsland device={device} />}
          {device.notch === 'notch' && <IPhoneNotch device={device} />}
          {children}
        </Screen>
      </div>
      {device.notch === 'home-button' && <HomeButton />}
      {isAppleMobile && device.notch !== 'home-button' && <div className="hw-side-btn right" />}
      {isAppleMobile && <div className="hw-side-btn left" />}
    </Shell>
  );
}