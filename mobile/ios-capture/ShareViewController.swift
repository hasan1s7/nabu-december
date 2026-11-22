import UIKit
import UniformTypeIdentifiers

// One deliberate plain-text/link handoff. No background extraction or upload.
final class ShareViewController: UIViewController {
    private let preview = UITextView()
    private let notice = UILabel()
    private let confirm = UIButton(type: .system)
    private let cancel = UIButton(type: .system)
    private var text: String?
    private var binding: String?
    private var prepared = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let heading = UILabel()
        heading.text = "Understand in Nabu"
        heading.font = .preferredFont(forTextStyle: .title2)
        heading.adjustsFontForContentSizeCategory = true
        heading.numberOfLines = 0
        preview.isEditable = false
        preview.font = .preferredFont(forTextStyle: .body)
        preview.adjustsFontForContentSizeCategory = true
        preview.accessibilityLabel = "Shared text preview"
        notice.text = "Loading your selection…"
        notice.numberOfLines = 0
        notice.font = .preferredFont(forTextStyle: .footnote)
        notice.adjustsFontForContentSizeCategory = true
        confirm.setTitle("Prepare in Nabu", for: .normal)
        confirm.isEnabled = false
        confirm.addTarget(self, action: #selector(prepare), for: .touchUpInside)
        cancel.setTitle("Cancel", for: .normal)
        cancel.addTarget(self, action: #selector(close), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [heading, preview, notice, confirm, cancel])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -20),
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 20),
            stack.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20),
            preview.heightAnchor.constraint(greaterThanOrEqualToConstant: 120),
            confirm.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            cancel.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        loadSelection()
    }

    private func fail(_ message: String) {
        text = nil
        preview.text = ""
        notice.text = message
        confirm.isEnabled = false
    }

    private func loadSelection() {
        do { binding = try NabuCaptureStore().currentBinding() }
        catch {
            fail("Open Nabu and sign in first, then share this selection again. Nothing has been saved.")
            return
        }
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        guard providers.count == 1, let provider = providers.first,
              provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) ||
                provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) else {
            fail("Share one plain-text selection or one link. You can paste a transcript in Nabu.")
            return
        }
        let type = provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier)
            ? UTType.plainText.identifier : UTType.url.identifier
        provider.loadItem(forTypeIdentifier: type, options: nil) { [weak self] value, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                let selected = (value as? String) ?? (value as? URL)?.absoluteString
                guard error == nil, let selected = selected, NabuCaptureStore.validText(selected) else {
                    self.fail("Share a plain-text selection of up to 20,000 characters. Nothing was saved or shortened.")
                    return
                }
                self.text = selected
                self.preview.text = selected
                self.notice.text = "Prepare this text for your current Nabu account? A protected draft stays on this device. It expires in 10 minutes; expired drafts are cleared when Nabu next checks them. Open Nabu yourself to review or discard it. Nothing is uploaded until you choose Open my passage. A new share replaces the previous pending share."
                self.confirm.isEnabled = true
            }
        }
    }

    @objc private func prepare() {
        guard !prepared, let text = text, let binding = binding else { return }
        do {
            try NabuCaptureStore().prepare(text: text, title: "Shared text", expectedBinding: binding)
            prepared = true
            self.text = nil
            preview.text = ""
            confirm.isHidden = true
            cancel.setTitle("Done", for: .normal)
            notice.text = "Ready. Close this sheet and open Nabu within 10 minutes. Choose Review shared text; you can still discard it. Nothing has been uploaded."
            UIAccessibility.post(notification: .announcement, argument: notice.text)
        } catch {
            fail("Your Nabu account changed or the handoff is unavailable. Open Nabu and share again. Nothing was uploaded.")
        }
    }

    @objc private func close() {
        text = nil
        preview.text = ""
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
