#!/usr/bin/env python3
"""修复迁移后残留问题: 补 compat 导入、icon 替换"""
import re, os

TARGET = r"D:\WorkBuddy Work\chaodao-zhilian\cdzl-frontend\src\plotpilot"

COMPAT_IMPORT = "import { useMessage, useDialog, useNotification } from '@/plotpilot/compat/naive-el'"
COMPAT_FUNCTIONS = ('useMessage(', 'useDialog(', 'useNotification(')

# @vicons 图标 → Element Plus icons 映射
ICON_MAP = {
    'Add': 'Plus', 'AddOutline': 'Plus', '+': 'Plus',
    'AddCircle': 'CirclePlus',
    'Close': 'Close', 'CloseOutline': 'Close', 'CloseCircle': 'CircleClose',
    'Edit': 'Edit', 'EditOutline': 'Edit',
    'Delete': 'Delete', 'DeleteOutline': 'Delete', 'Trash': 'Delete',
    'Save': 'Check', 'SaveOutline': 'Check',
    'Search': 'Search', 'SearchOutline': 'Search',
    'Refresh': 'Refresh', 'RefreshOutline': 'Refresh',
    'Settings': 'Setting', 'SettingsOutline': 'Setting',
    'Home': 'HomeFilled', 'HomeOutline': 'HomeFilled',
    'ArrowBack': 'ArrowLeft', 'ArrowBackOutline': 'ArrowLeft',
    'ArrowForward': 'ArrowRight', 'ArrowForwardOutline': 'ArrowRight',
    'ChevronDown': 'ArrowDown', 'ChevronDownOutline': 'ArrowDown',
    'ChevronUp': 'ArrowUp', 'ChevronUpOutline': 'ArrowUp',
    'ChevronLeft': 'ArrowLeft',
    'ChevronRight': 'ArrowRight',
    'Checkmark': 'Check', 'CheckmarkOutline': 'Check',
    'CheckmarkCircle': 'CircleCheck',
    'Download': 'Download', 'DownloadOutline': 'Download',
    'Upload': 'Upload', 'UploadOutline': 'Upload',
    'Copy': 'CopyDocument', 'CopyOutline': 'CopyDocument',
    'Eye': 'View', 'EyeOutline': 'View',
    'EyeOff': 'Hide', 'EyeOffOutline': 'Hide',
    'Information': 'InfoFilled', 'InformationCircle': 'InfoFilled',
    'Warning': 'Warning', 'WarningOutline': 'Warning',
    'AlertCircle': 'WarningFilled',
    'Person': 'User', 'PersonOutline': 'User',
    'People': 'UserFilled', 'PeopleOutline': 'UserFilled',
    'Filter': 'Filter', 'FilterOutline': 'Filter',
    'Book': 'Document', 'BookOutline': 'Document',
    'Folder': 'Folder', 'FolderOpen': 'FolderOpened',
    'Link': 'Link', 'LinkOutline': 'Link',
    'Play': 'VideoPlay', 'PlayOutline': 'VideoPlay',
    'Pause': 'VideoPause', 'Stop': 'VideoPause',
    'SwapHorizontal': 'Sort', 'SwapVertical': 'Sort',
    'Chatbubbles': 'ChatDotRound', 'Chatbubble': 'ChatDotRound',
    'Bulb': 'Opportunity', 'BulbOutline': 'Sunny',
    'Star': 'Star', 'StarOutline': 'Star',
    'Heart': 'StarFilled', 'HeartOutline': 'Star',
    'Time': 'Clock', 'TimeOutline': 'Clock',
    'Calendar': 'Calendar', 'CalendarOutline': 'Calendar',
    'Cloud': 'Cloudy', 'CloudOutline': 'Cloudy',
    'Newspaper': 'Document', 'DocumentText': 'Document',
    'GitBranch': 'Share', 'GitNetwork': 'Connection',
    'Mail': 'Message', 'MailOutline': 'Message',
    'Notifications': 'Bell', 'NotificationsOutline': 'Bell',
    'Options': 'MoreFilled', 'OptionsOutline': 'More',
    'More': 'MoreFilled',
    'EllipsisHorizontal': 'MoreFilled',
    'EllipsisHorizontalOutline': 'More',
    'Pencil': 'Edit',
    'Reload': 'Refresh',
    'Fullscreen': 'FullScreen', 'FullscreenOutline': 'FullScreen',
    'Expand': 'FullScreen', 'ExpandOutline': 'FullScreen',
    'Contract': 'Minus',
    'Cog': 'Setting',
    'FileTray': 'FolderOpened',
    'Sync': 'Refresh', 'SyncOutline': 'Refresh',
    'ColorPalette': 'Brush', 'ColorPaletteOutline': 'Brush',
    'List': 'List', 'ListOutline': 'List',
    'Grid': 'Grid', 'GridOutline': 'Grid',
    'Open': 'TopRight',
    'LockClosed': 'Lock', 'LockOpen': 'Unlock',
    'Shuffle': 'RefreshRight',
    'Construct': 'Setting', 'ConstructOutline': 'Setting',
    'ReturnUpBack': 'Back',
    'Terminal': 'Monitor',
    'Pulse': 'DataAnalysis',
    'TrendingUp': 'TrendCharts',
    'Code': 'Connection',
    'CodeSlash': 'Connection',
    'Hammer': 'Setting',
    'Help': 'QuestionFilled', 'HelpCircle': 'QuestionFilled',
    'Bug': 'Warning',
    'Happy': 'Smile',
    'Sad': 'Sunny',
    'ThumbsUp': 'Star',
    'ThumbsDown': 'Close',
    'Barcode': 'Menu',
    'QrCode': 'Menu',
    'Print': 'Printer', 'PrintOutline': 'Printer',
    'Share': 'Share', 'ShareSocial': 'Share',
    'Map': 'Location', 'MapOutline': 'Location',
    'Navigate': 'LocationFilled',
    'Pin': 'MapLocation', 'PinOutline': 'MapLocation',
    'Compass': 'Aim',
    'Locate': 'Aim',
    'Cube': 'Box',
    'Images': 'PictureFilled', 'Image': 'Picture',
    'ImageOutline': 'Picture',
    'Videocam': 'VideoCamera',
    'Mic': 'Microphone', 'MicOutline': 'Microphone',
    'MusicalNotes': 'Headset',
    'Headset': 'Headset',
    'Wifi': 'Connection',
    'PhonePortrait': 'Phone',
    'Desktop': 'Monitor',
    'Laptop': 'Monitor',
    'TabletPortrait': 'Iphone',
    'Flash': 'Lightning',
    'Flashlight': 'Sunny',
    'Key': 'Key', 'KeyOutline': 'Key',
    'Shield': 'CircleCheck', 'ShieldCheckmark': 'CircleCheck',
    'ShieldHalf': 'Warning',
    'Document': 'Document',
    'DocumentAttach': 'Paperclip',
    'Clipboard': 'List',
    'Archive': 'FolderOpened',
    'Apps': 'Grid',
    'Restaurant': 'Dish',
    'Medal': 'Medal', 'MedalOutline': 'Medal',
    'Trophy': 'Trophy',
    'Cash': 'Money', 'CashOutline': 'Money',
    'Card': 'CreditCard',
    'Wallet': 'Wallet', 'WalletOutline': 'Wallet',
    'BarChart': 'DataLine',
    'PieChart': 'PieChart',
    'StatsChart': 'DataAnalysis',
    'Analytics': 'TrendCharts',
    'IceCream': 'Dish',
    'Sunny': 'Sunny',
    'Moon': 'Moon',
    'PartlySunny': 'PartlyCloudy',
    'Rainy': 'Sunrise',
    'Snow': 'Sunrise',
    'Thunderstorm': 'Lightning',
    'Umbrella': 'Sunny',
}


def add_compat_import(filepath, content):
    """给使用 useMessage/useDialog/useNotification 的文件添加 compat import"""
    needs = set()
    if 'useMessage(' in content: needs.add('useMessage')
    if 'useDialog(' in content: needs.add('useDialog')
    if 'useNotification(' in content: needs.add('useNotification')

    if not needs:
        return content

    import_line = f"import {{ {', '.join(sorted(needs))} }} from '@/plotpilot/compat/naive-el'"
    
    if '.vue' in filepath:
        # 在 <script 标签后添加
        content = re.sub(
            r'(<script[^>]*>\s*\n)',
            f'\\1{import_line}\n',
            content, count=1
        )
    else:
        # .ts: 在文件开头其他 import 之后添加
        if "from '@/plotpilot/compat/naive-el'" not in content:
            lines = content.split('\n')
            insert_at = len(lines)
            for i, line in enumerate(lines):
                if line.startswith('import '):
                    insert_at = i + 1
            lines.insert(insert_at, import_line)
            content = '\n'.join(lines)

    return content


def main():
    fixed = 0
    for root, dirs, files in os.walk(TARGET):
        for f in files:
            if not f.endswith(('.vue', '.ts')):
                continue
            fp = os.path.join(root, f)
            with open(fp, 'r', encoding='utf-8', errors='replace') as fh:
                content = fh.read()

            modified = False

            # 添加 compat import
            new_content = add_compat_import(fp, content)
            if new_content != content:
                content = new_content
                modified = True

            if modified:
                with open(fp, 'w', encoding='utf-8') as fh:
                    fh.write(content)
                fixed += 1
                print(f"  ✓ {os.path.relpath(fp, TARGET)}")

    print(f"\n修复完成: {fixed} 文件")


if __name__ == '__main__':
    main()
