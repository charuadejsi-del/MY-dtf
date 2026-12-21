import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

class SupportWhatsApp extends StatelessWidget {
  const SupportWhatsApp({super.key});
  Future<List<Map<String,dynamic>>> _load() async {
    final data=await Supabase.instance.client.from('dtf_support_contacts').select('id,label_ar,label_fr,phone').eq('enabled',true).order('sort');
    return data.where((c)=>RegExp(r'^[1-9][0-9]{7,14}$').hasMatch(c['phone'].toString())).toList();
  }
  @override
  Widget build(BuildContext context) => FloatingActionButton(
    heroTag:'mydtf-support',backgroundColor:const Color(0xff25d366),foregroundColor:const Color(0xff092d1a),
    tooltip:'تواصل مع الورشة · WhatsApp',child:const Icon(Icons.chat),
    onPressed:(){
      final future=_load();
      showModalBottomSheet<void>(context:context,builder:(ctx)=>SafeArea(child:FutureBuilder<List<Map<String,dynamic>>>(
        future:future,builder:(ctx,snapshot){
          if(snapshot.hasError)return const Padding(padding:EdgeInsets.all(24),child:Text('تعذّر تحميل الأرقام. أعد المحاولة.'));
          if(!snapshot.hasData)return const Padding(padding:EdgeInsets.all(24),child:Center(child:CircularProgressIndicator()));
          final items=snapshot.data!;
          return ListView(shrinkWrap:true,children:[const ListTile(title:Text('تواصل مع الورشة · WhatsApp')),if(items.isEmpty)const ListTile(title:Text('لا توجد أرقام متاحة حالياً.')),for(final c in items)ListTile(leading:const Icon(Icons.chat),title:Text(c['label_ar'].toString()),subtitle:Text(c['label_fr'].toString()),onTap:()async{
            final uri=Uri.https('wa.me','/'+c['phone'].toString(),{'text':'السلام عليكم، أتواصل معكم من MY DTF.'});
            try{if(await launchUrl(uri,mode:LaunchMode.externalApplication)){if(ctx.mounted)Navigator.pop(ctx);return;}}catch(_){}
            if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content:Text('تعذّر فتح واتساب')));
          })]);
        },
      )));
    },
  );
}
