// App.vue 의 시트는 처음 필요할 때 defineAsyncComponent 로 불러온다(첫 화면 번들 제외).
// App 단위 시험에서는 시트를 미리 불러 두어 열리자마자 DOM 에 나타나게 한다(불러오기 시간 때문에 시험이 흔들리지 않게).
import '../components/sheets/PublicShareConfirm.vue'
import '../components/sheets/PairRequestSheet.vue'
import '../components/sheets/PairConfirmSheet.vue'
import '../components/sheets/GroupInviteSheet.vue'
import '../components/sheets/GroupInviteRequestSheet.vue'
import '../components/sheets/LegacyInviteSheet.vue'
import '../components/sheets/MultiDownloadSheet.vue'
import '../components/sheets/GroupJoinSheet.vue'
import '../components/sheets/RoomAddSheet.vue'
import '../components/sheets/PictureCodeEnterSheet.vue'
import '../components/sheets/ShareConfirmSheet.vue'
