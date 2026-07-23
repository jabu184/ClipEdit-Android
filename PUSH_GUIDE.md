# How to push the APK build to GitHub

From your PC (not the tablet), open Command Prompt or PowerShell and run:

```powershell
cd %USERPROFILE%\Downloads\clipedit-android
git init
git checkout -b main
git add -A
git commit -m "ClipEdit Android APK build — all files"
git remote add origin https://github.com/jabu184/ClipEdit-Android.git
git push origin main --force
```

GitHub will ask for your username and password. Use **your GitHub password OR a Personal Access Token** as the password.
