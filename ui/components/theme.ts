import type { ThemeConfig } from 'antd'

// Unify D16. Both the native controls and Ant Design use the same light palette.
export const font = 'Inter, "Segoe UI", Arial, sans-serif'
export const theme: ThemeConfig = {
  token: {
    colorPrimary: '#2c60ce', colorPrimaryHover: '#2452b6', colorPrimaryActive: '#2452b6',
    colorError: '#bd3e4e', colorErrorHover: '#bd3e4e', colorLink: '#2c60ce', colorLinkHover: '#2452b6',
    colorText: '#1b2d47', colorBorder: '#d5deea', fontFamily: font, fontSize: 14,
    borderRadius: 6, borderRadiusSM: 6, controlHeight: 33, controlHeightSM: 33,
    motionDurationMid: '0.15s',
  },
  components: {
    Button: {
      fontWeight: 550, paddingInline: 9, paddingInlineSM: 9,
      defaultShadow: 'none', dangerShadow: 'none', primaryShadow: '0 2px 2px #204e9a14',
      defaultHoverBg: '#f3f6fa', defaultHoverBorderColor: '#b8c7da', defaultHoverColor: '#1b2d47',
      defaultActiveBg: '#f3f6fa', defaultActiveBorderColor: '#b8c7da', defaultActiveColor: '#1b2d47',
      textTextColor: '#5c6d83', textTextHoverColor: '#1b2d47', textHoverBg: '#f3f6fa',
    },
  },
}
