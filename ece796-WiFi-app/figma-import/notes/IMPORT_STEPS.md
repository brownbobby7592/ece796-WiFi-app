# Figma Import Steps

1. Put your Figma ZIP file in this folder:
   - `figma-import/raw-export`

2. Extract the ZIP here (keep all original folders):
   - `figma-import/raw-export`

3. After extracting, we will sort files into:
   - `assets/images` (png/webp/jpg)
   - `assets/icons` (svg)
   - `constants` (colors, spacing, typography)
   - `app` (screen UI code)

4. Run the app:
   - `npm run android`

5. If Android emulator is not open:
   - Open Android Studio
   - Start a virtual device (AVD)
   - Re-run: `npm run android`
