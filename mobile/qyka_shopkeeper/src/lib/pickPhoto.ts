import * as ImagePicker from 'expo-image-picker';

/**
 * Why a photo couldn't be taken or picked. Shown under the field that asked (see PhotoProblem), never as a pop-up.
 * `settings` means the phone is blocking access, and only its Settings can turn it back on.
 */
export class PhotoError extends Error {
  settings: boolean;
  constructor(message: string, settings = false) {
    super(message);
    this.settings = settings;
  }
}

/**
 * Takes a photo or picks one from the library and returns its local uri, or null if cancelled. Throws a PhotoError when
 * it can't (access blocked, no camera). UI only: nothing is uploaded.
 *
 * The permission answer isn't trusted on its own: some phones report the camera as not allowed when it is, so the camera
 * is tried anyway, and it is the camera refusing that counts.
 */
export async function pickPhoto(source: 'camera' | 'library', options?: { front?: boolean; devFallback?: boolean }): Promise<string | null> {
  const camera = source === 'camera';
  let granted = true;
  try {
    granted = (camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()).granted;
  } catch {
    // Couldn't even ask: let the picker itself decide.
  }
  try {
    const result = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7, cameraType: options?.front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    return !result.canceled && result.assets[0] ? result.assets[0].uri : null;
  } catch {
    if (!granted) throw new PhotoError(camera ? 'Camera access is off for Qyka Hub.' : 'Photo access is off for Qyka Hub.', true);
    // Development only: a simulator has no camera, so pick from the library instead and the flow can still be tested.
    if (__DEV__ && camera && options?.devFallback) return pickPhoto('library');
    throw new PhotoError(camera ? "The camera didn't open. Close any other app using it, then try again." : "Your photos didn't open. Please try again.");
  }
}
