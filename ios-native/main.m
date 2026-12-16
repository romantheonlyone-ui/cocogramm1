#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

// Сервер Cocogramm живёт в облаке. Никакого экрана с IP-адресом:
// приложение сразу открывает облачный мессенджер.
static NSString *const CocogrammServerURL = @"https://cocogramm-pink-2026.onrender.com/";

static UIColor *CocoPink(void) { return [UIColor colorWithRed:1.0 green:0.31 blue:0.60 alpha:1.0]; }
static UIColor *CocoInk(void) { return [UIColor colorWithRed:0.24 green:0.11 blue:0.17 alpha:1.0]; }
static UIColor *CocoMuted(void) { return [UIColor colorWithRed:0.64 green:0.45 blue:0.54 alpha:1.0]; }

@interface CocogrammViewController : UIViewController <WKNavigationDelegate, WKUIDelegate>
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) UIView *overlay;
@property (nonatomic, strong) UIActivityIndicatorView *spinner;
@property (nonatomic, strong) UILabel *statusLabel;
@property (nonatomic, strong) UIButton *retryButton;
@property (nonatomic, strong) CAGradientLayer *gradient;
@property (nonatomic, copy) NSString *server;
@property (nonatomic, assign) NSInteger retryCount;
@property (nonatomic, assign) BOOL loading;
@end

@implementation CocogrammViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.server = CocogrammServerURL;
    self.retryCount = 0;
    self.view.backgroundColor = [UIColor colorWithRed:1.0 green:0.96 blue:0.98 alpha:1.0];

    self.gradient = [CAGradientLayer layer];
    self.gradient.colors = @[
        (id)[UIColor colorWithRed:1.0 green:0.95 blue:0.98 alpha:1.0].CGColor,
        (id)[UIColor colorWithRed:1.0 green:0.84 blue:0.92 alpha:1.0].CGColor,
        (id)[UIColor colorWithRed:1.0 green:0.76 blue:0.88 alpha:1.0].CGColor
    ];
    self.gradient.startPoint = CGPointMake(0, 0);
    self.gradient.endPoint = CGPointMake(1, 1);
    [self.view.layer insertSublayer:self.gradient atIndex:0];

    [self buildWebView];
    [self buildOverlay];

    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(becameActive)
                                                 name:UIApplicationDidBecomeActiveNotification
                                               object:nil];

    [self loadCocogramm];
}

- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    self.gradient.frame = self.view.bounds;
}

- (UIStatusBarStyle)preferredStatusBarStyle {
    return UIStatusBarStyleDarkContent;
}

- (void)dealloc {
    [[NSNotificationCenter defaultCenter] removeObserver:self];
}

#pragma mark - UI

- (UILabel *)label:(NSString *)text size:(CGFloat)size weight:(UIFontWeight)weight color:(UIColor *)color {
    UILabel *label = [[UILabel alloc] init];
    label.translatesAutoresizingMaskIntoConstraints = NO;
    label.text = text;
    label.font = [UIFont systemFontOfSize:size weight:weight];
    label.textColor = color;
    label.numberOfLines = 0;
    label.textAlignment = NSTextAlignmentCenter;
    return label;
}

- (void)buildWebView {
    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    config.allowsInlineMediaPlayback = YES;
    config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    config.websiteDataStore = [WKWebsiteDataStore defaultDataStore];

    WKWebView *web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    web.translatesAutoresizingMaskIntoConstraints = NO;
    web.navigationDelegate = self;
    web.UIDelegate = self;
    web.backgroundColor = [UIColor colorWithRed:1.0 green:0.95 blue:0.98 alpha:1.0];
    web.opaque = NO;
    web.alpha = 0.0;
    [self.view addSubview:web];
    self.webView = web;

    [NSLayoutConstraint activateConstraints:@[
        [web.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [web.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [web.topAnchor constraintEqualToAnchor:self.view.topAnchor],
        [web.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor]
    ]];
}

- (void)buildOverlay {
    UIView *overlay = [[UIView alloc] initWithFrame:CGRectZero];
    overlay.translatesAutoresizingMaskIntoConstraints = NO;
    overlay.backgroundColor = [UIColor clearColor];
    [self.view addSubview:overlay];
    self.overlay = overlay;

    [NSLayoutConstraint activateConstraints:@[
        [overlay.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [overlay.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [overlay.topAnchor constraintEqualToAnchor:self.view.topAnchor],
        [overlay.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor]
    ]];

    UIImageView *logo = [[UIImageView alloc] initWithImage:[UIImage imageNamed:@"Logo"]];
    logo.translatesAutoresizingMaskIntoConstraints = NO;
    logo.contentMode = UIViewContentModeScaleAspectFit;
    logo.layer.cornerRadius = 26;
    logo.layer.shadowColor = [UIColor colorWithRed:0.71 green:0.12 blue:0.38 alpha:0.35].CGColor;
    logo.layer.shadowOpacity = 1;
    logo.layer.shadowRadius = 22;
    logo.layer.shadowOffset = CGSizeMake(0, 12);
    [overlay addSubview:logo];

    UILabel *title = [self label:@"Cocogramm" size:38 weight:UIFontWeightHeavy color:CocoInk()];
    [overlay addSubview:title];

    UILabel *tagline = [self label:@"Розовый мессенджер с подарками" size:16 weight:UIFontWeightMedium color:CocoMuted()];
    [overlay addSubview:tagline];

    UIActivityIndicatorView *spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    spinner.translatesAutoresizingMaskIntoConstraints = NO;
    spinner.color = CocoPink();
    spinner.hidesWhenStopped = NO;
    [overlay addSubview:spinner];
    self.spinner = spinner;

    UILabel *status = [self label:@"Подключаемся к облаку…" size:14 weight:UIFontWeightMedium color:CocoMuted()];
    [overlay addSubview:status];
    self.statusLabel = status;

    UIButton *retry = [UIButton buttonWithType:UIButtonTypeSystem];
    retry.translatesAutoresizingMaskIntoConstraints = NO;
    [retry setTitle:@"Попробовать снова" forState:UIControlStateNormal];
    [retry setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];
    retry.titleLabel.font = [UIFont systemFontOfSize:16 weight:UIFontWeightBold];
    retry.backgroundColor = CocoPink();
    retry.layer.cornerRadius = 16;
    retry.layer.shadowColor = [UIColor colorWithRed:0.90 green:0.18 blue:0.50 alpha:0.35].CGColor;
    retry.layer.shadowOpacity = 1;
    retry.layer.shadowRadius = 14;
    retry.layer.shadowOffset = CGSizeMake(0, 8);
    retry.hidden = YES;
    [retry addTarget:self action:@selector(retryTapped) forControlEvents:UIControlEventTouchUpInside];
    [overlay addSubview:retry];
    self.retryButton = retry;

    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [logo.centerXAnchor constraintEqualToAnchor:overlay.centerXAnchor],
        [logo.centerYAnchor constraintEqualToAnchor:overlay.centerYAnchor constant:-110],
        [logo.widthAnchor constraintEqualToConstant:104],
        [logo.heightAnchor constraintEqualToConstant:104],

        [title.topAnchor constraintEqualToAnchor:logo.bottomAnchor constant:18],
        [title.leadingAnchor constraintEqualToAnchor:overlay.leadingAnchor constant:28],
        [title.trailingAnchor constraintEqualToAnchor:overlay.trailingAnchor constant:-28],

        [tagline.topAnchor constraintEqualToAnchor:title.bottomAnchor constant:6],
        [tagline.leadingAnchor constraintEqualToAnchor:overlay.leadingAnchor constant:28],
        [tagline.trailingAnchor constraintEqualToAnchor:overlay.trailingAnchor constant:-28],

        [spinner.topAnchor constraintEqualToAnchor:tagline.bottomAnchor constant:26],
        [spinner.centerXAnchor constraintEqualToAnchor:overlay.centerXAnchor],

        [status.topAnchor constraintEqualToAnchor:spinner.bottomAnchor constant:10],
        [status.leadingAnchor constraintEqualToAnchor:overlay.leadingAnchor constant:28],
        [status.trailingAnchor constraintEqualToAnchor:overlay.trailingAnchor constant:-28],

        [retry.topAnchor constraintEqualToAnchor:status.bottomAnchor constant:18],
        [retry.centerXAnchor constraintEqualToAnchor:overlay.centerXAnchor],
        [retry.widthAnchor constraintEqualToConstant:220],
        [retry.heightAnchor constraintEqualToConstant:52],

        [status.bottomAnchor constraintLessThanOrEqualToAnchor:safe.bottomAnchor constant:-24]
    ]];
}

#pragma mark - Loading

- (void)loadCocogramm {
    NSURL *url = [NSURL URLWithString:self.server];
    if (!url) {
        [self showOffline:@"Не удалось открыть адрес Cocogramm."];
        return;
    }
    self.loading = YES;
    self.retryButton.hidden = YES;
    self.statusLabel.text = self.retryCount > 0 ? @"Сервер просыпается…" : @"Подключаемся к облаку…";
    [self.spinner startAnimating];

    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url
                                                           cachePolicy:NSURLRequestReloadIgnoringLocalCacheData
                                                       timeoutInterval:50];
    [request setValue:@"Cocogramm-iOS/1.2" forHTTPHeaderField:@"User-Agent"];
    [self.webView loadRequest:request];
}

- (void)retryTapped {
    self.retryCount = 0;
    [self loadCocogramm];
}

- (void)becameActive {
    if (!self.webView.isLoading && self.webView.alpha < 0.01) {
        [self loadCocogramm];
    }
}

- (void)showOffline:(NSString *)message {
    self.loading = NO;
    [self.spinner stopAnimating];
    self.statusLabel.text = message;
    self.retryButton.hidden = NO;
    self.overlay.hidden = NO;
    self.webView.alpha = 0.0;
}

#pragma mark - WKNavigationDelegate

- (void)webView:(WKWebView *)webView didStartProvisionalNavigation:(WKNavigation *)navigation {
    self.loading = YES;
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    self.loading = NO;
    self.retryCount = 0;
    [self.spinner stopAnimating];
    self.retryButton.hidden = YES;
    self.overlay.hidden = YES;
    [UIView animateWithDuration:0.25 animations:^{
        self.webView.alpha = 1.0;
    }];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (error.code == NSURLErrorCancelled) return;
    self.loading = NO;
    self.retryCount += 1;

    NSString *message = @"Сервер не отвечает. Проверьте интернет.";
    if (error.code == NSURLErrorNotConnectedToInternet) {
        message = @"Нет подключения к интернету. Подключитесь и попробуйте снова.";
    } else if (error.code == NSURLErrorTimedOut || error.code == NSURLErrorCannotConnectToHost) {
        message = @"Бесплатный сервер просыпается. Попробуем ещё раз…";
    }

    // Render засыпает после простоя. Несколько раз пробуем сами,
    // чтобы человеку не пришлось жать кнопку.
    if (self.retryCount <= 5) {
        [self showOffline:message];
        __weak typeof(self) weakSelf = self;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(4.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
            __strong typeof(weakSelf) strongSelf = weakSelf;
            if (strongSelf && strongSelf.webView.alpha == 0.0) {
                [strongSelf loadCocogramm];
            }
        });
    } else {
        [self showOffline:@"Сервер всё ещё спит. Нажмите «Попробовать снова» через минуту."];
    }
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    [self loadCocogramm];
}

- (void)webView:(WKWebView *)webView
    requestMediaCapturePermissionForOrigin:(WKSecurityOrigin *)origin
    initiatedByFrame:(WKFrameInfo *)frame
    type:(WKMediaCaptureType)type
    decisionHandler:(void (^)(WKPermissionDecision decision))decisionHandler API_AVAILABLE(ios(15.0)) {
    NSString *serverHost = [NSURL URLWithString:self.server].host;
    if (serverHost.length > 0 && [origin.host isEqualToString:serverHost]) {
        decisionHandler(WKPermissionDecisionGrant);
    } else {
        decisionHandler(WKPermissionDecisionDeny);
    }
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = action.request.URL;
    if (!url) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    NSString *scheme = url.scheme.lowercaseString;
    if (![scheme isEqualToString:@"http"] && ![scheme isEqualToString:@"https"] && ![scheme isEqualToString:@"about"]) {
        [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    NSString *serverHost = [NSURL URLWithString:self.server].host;
    if (action.navigationType == WKNavigationTypeLinkActivated && serverHost.length > 0 && ![url.host isEqualToString:serverHost]) {
        [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    decisionHandler(WKNavigationActionPolicyAllow);
}

- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
   forNavigationAction:(WKNavigationAction *)navigationAction
        windowFeatures:(WKWindowFeatures *)windowFeatures {
    if (!navigationAction.targetFrame) {
        NSURL *url = navigationAction.request.URL;
        NSString *serverHost = [NSURL URLWithString:self.server].host;
        if (url && serverHost.length > 0 && ![url.host isEqualToString:serverHost]) {
            [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
        } else if (url) {
            [webView loadRequest:navigationAction.request];
        }
    }
    return nil;
}

@end

@interface CocogrammAppDelegate : UIResponder <UIApplicationDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation CocogrammAppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.rootViewController = [[CocogrammViewController alloc] init];
    [self.window makeKeyAndVisible];
    return YES;
}

@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass([CocogrammAppDelegate class]));
    }
}
