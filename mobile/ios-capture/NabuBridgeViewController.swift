import Capacitor

class NabuBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NabuCapturePlugin())
    }
}
